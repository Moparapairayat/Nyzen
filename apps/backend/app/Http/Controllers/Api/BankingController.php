<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BankBeneficiary;
use App\Models\KycSubmission;
use App\Models\ServiceCatalogItem;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserBankAccount;
use App\Services\BankAccountBillingService;
use App\Services\Banking\BankDirectory;
use App\Services\PiiProtectionService;
use App\Services\UserNotificationService;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class BankingController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
        private readonly BankAccountBillingService $billing,
        private readonly PiiProtectionService $pii,
    ) {}

    public function create(): JsonResponse
    {
        /** @var User $user */
        $user = request()->user();
        $walletSummary = $this->walletFlow->summarizeWallets($user);
        $activeCurrency = strtoupper((string) ($walletSummary['active_currency'] ?? 'USD'));
        $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
        $walletBalance = round($this->walletFlow->displayBalance($wallet, $activeCurrency), 2);
        $defaultReceivingAccount = UserBankAccount::query()
            ->where('user_id', $user->id)
            ->whereRaw('UPPER(currency) = ?', [$activeCurrency])
            ->whereRaw('LOWER(status) = ?', ['active'])
            ->orderByDesc('is_default')
            ->latest('id')
            ->first();

        return response()->json([
            'banks' => $this->availableTransferBanks(),
            'channels' => ['BANK'],
            'supported_accounts' => $this->walletFlow->supportedBankAccountCurrencies(),
            'beneficiaries' => BankBeneficiary::query()
                ->where('user_id', $user->id)
                ->where('is_active', true)
                ->latest('id')
                ->limit(20)
                ->get()
                ->map(fn (BankBeneficiary $item): array => $this->serializeBeneficiary($item))
                ->values(),
            'source' => [
                'wallet' => [
                    'currency' => $activeCurrency,
                    'available_balance' => $walletBalance,
                    'status' => (string) $wallet->status,
                ],
                'default_receiving_account' => $defaultReceivingAccount instanceof UserBankAccount
                    ? $this->serializeBankAccount($defaultReceivingAccount)
                    : null,
            ],
            'transfer_types' => $this->transferTypeCatalog($activeCurrency),
            'transfer_types_by_currency' => collect($this->walletFlow->supportedBankAccountCurrencies())
                ->mapWithKeys(fn (array $item): array => [
                    strtoupper((string) ($item['currency'] ?? 'USD')) => $this->transferTypeCatalog((string) ($item['currency'] ?? 'USD')),
                ]),
            'limits' => [
                'currency' => $activeCurrency,
                'single_min' => (float) ($this->transferTypeCatalog($activeCurrency)[0]['min_amount'] ?? 0),
                'single_max' => (float) collect($this->transferTypeCatalog($activeCurrency))->max('max_amount'),
            ],
        ]);
    }

    public function preview(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $validated = $request->validate([
            'beneficiary_id' => ['nullable', 'integer'],
            'bank_id' => ['nullable', 'string', 'max:80'],
            'bank_name' => ['nullable', 'string', 'max:140'],
            'bank_code' => ['nullable', 'string', 'max:80'],
            'country_code' => ['nullable', 'string', 'size:2'],
            'payout_currency' => ['nullable', 'string', 'between:3,4'],
            'account_number' => ['required_without:beneficiary_id', 'string', 'max:80'],
            'account_name' => ['nullable', 'string', 'max:140'],
            'routing_number' => ['nullable', 'string', 'max:80'],
            'swift_code' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'currency' => ['nullable', 'string', 'between:3,4'],
            'transfer_type' => ['nullable', 'string', 'max:40'],
        ]);

        $quote = $this->buildTransferQuote($user, $validated, true);

        return response()->json([
            'quote' => $quote['quote'],
            'beneficiary' => $quote['beneficiary'],
            'source' => $quote['source'],
            'transfer_type' => $quote['transfer_type'],
            'bank' => $quote['bank'],
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'beneficiary_id' => ['nullable', 'integer'],
            'bank_id' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'bank_name' => ['nullable', 'string', 'max:140'],
            'bank_code' => ['nullable', 'string', 'max:80'],
            'country_code' => ['nullable', 'string', 'size:2'],
            'payout_currency' => ['nullable', 'string', 'between:3,4'],
            'account_number' => ['required', 'string', 'max:80'],
            'account_name' => ['nullable', 'string', 'max:140'],
            'routing_number' => ['nullable', 'string', 'max:80'],
            'swift_code' => ['nullable', 'string', 'max:80'],
            'reference' => ['nullable', 'string', 'max:120'],
            'transfer_type' => ['nullable', 'string', 'max:40'],
            'save_beneficiary' => ['nullable', 'boolean'],
            'beneficiary_nickname' => ['nullable', 'string', 'max:140'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        /** @var User $user */
        $user = $request->user();
        TransactionPin::verify($user, (string) $validated['pin']);
        $quote = $this->buildTransferQuote($user, $validated, true);
        /** @var \App\Models\Wallet $wallet */
        $wallet = $quote['wallet'];
        $amount = (float) ($quote['quote']['source_amount'] ?? $quote['quote']['amount'] ?? 0);
        $fee = (float) ($quote['quote']['source_fee'] ?? $quote['quote']['fee'] ?? 0);
        $totalDebit = (float) $quote['quote']['total_debit'];
        $beneficiaryPayload = $quote['beneficiary'];
        $sourceCurrency = (string) ($quote['quote']['source_currency'] ?? $quote['quote']['currency'] ?? $wallet->getAttribute('requested_currency') ?? $wallet->currency);
        $payoutCurrency = (string) ($quote['quote']['payout_currency'] ?? $sourceCurrency);
        $savedBeneficiary = null;

        if ((bool) ($validated['save_beneficiary'] ?? false)) {
            $savedBeneficiary = $this->upsertBeneficiary($user, array_merge(
                $beneficiaryPayload,
                [
                    'beneficiary_name' => trim((string) ($validated['beneficiary_nickname'] ?? '')) ?: (string) ($beneficiaryPayload['beneficiary_name'] ?? ''),
                ],
            ));
        }

        $statusNow = now()->toIso8601String();
        $statusTimeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your payout request was created and the debit was reserved from your wallet.',
                'at' => $statusNow,
                'state' => 'done',
            ],
            [
                'code' => 'manual_review',
                'label' => 'Manual Review',
                'description' => 'NyZen operations will review the beneficiary and bank payout details.',
                'at' => null,
                'state' => 'active',
            ],
            [
                'code' => 'bank_processing',
                'label' => 'Bank Processing',
                'description' => 'The destination bank will process the payout after approval.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The funds arrive in the beneficiary bank account.',
                'at' => null,
                'state' => 'todo',
            ],
        ];
        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'bank_transfer',
            'debit',
            $amount,
            $fee,
            -$totalDebit,
            $validated['note'] ?? ('Bank transfer to '.($beneficiaryPayload['account_name'] ?? 'beneficiary')),
            [
                'bank_name' => $beneficiaryPayload['bank_name'],
                'bank_code' => $beneficiaryPayload['bank_code'] ?: null,
                'country_code' => $beneficiaryPayload['country_code'] ?: null,
                'account_number' => $beneficiaryPayload['account_number'],
                'account_number_hash' => $this->pii->identifierHash($beneficiaryPayload['account_number'] ?? null),
                'account_number_last4' => substr((string) ($beneficiaryPayload['account_number'] ?? ''), -4) ?: null,
                'masked_account_number' => $beneficiaryPayload['masked_account_number'],
                'account_name' => $beneficiaryPayload['account_name'],
                'routing_number' => $beneficiaryPayload['routing_number'] ?: null,
                'swift_code' => $beneficiaryPayload['swift_code'] ?: null,
                'source_currency' => $sourceCurrency,
                'source_amount' => $amount,
                'source_fee' => $fee,
                'payout_currency' => $payoutCurrency,
                'payout_amount' => (float) ($quote['quote']['payout_amount'] ?? $amount),
                'payout_fee' => (float) ($quote['quote']['payout_fee'] ?? $fee),
                'payout_total' => (float) ($quote['quote']['payout_total'] ?? $totalDebit),
                'recipient_gets' => (float) ($quote['quote']['recipient_gets'] ?? 0),
                'conversion_applied' => (bool) ($quote['quote']['conversion_applied'] ?? false),
                'fx_rate' => (float) ($quote['quote']['fx_rate'] ?? 1),
                'fx_label' => (string) ($quote['quote']['fx_label'] ?? ''),
                'transfer_type' => $quote['transfer_type']['code'],
                'transfer_type_label' => $quote['transfer_type']['label'],
                'settlement_eta' => $quote['transfer_type']['settlement_eta'],
                'reference_note' => trim((string) ($validated['reference'] ?? '')) ?: null,
                'note' => trim((string) ($validated['note'] ?? '')) ?: null,
                'total_debit' => $totalDebit,
                'beneficiary_id' => $savedBeneficiary?->id ?? ($beneficiaryPayload['id'] ?? null),
                'counterparty' => [
                    'type' => 'BANK',
                    'name' => $beneficiaryPayload['bank_name'],
                    'account_number' => $beneficiaryPayload['masked_account_number'],
                    'account_number_last4' => substr((string) ($beneficiaryPayload['account_number'] ?? ''), -4) ?: null,
                    'beneficiary_name' => $beneficiaryPayload['account_name'],
                ],
                'bank_transfer' => [
                    'bank' => $quote['bank'],
                    'beneficiary' => $beneficiaryPayload,
                    'source' => $quote['source'],
                    'fee_quote' => $quote['quote'],
                    'processing_model' => 'manual',
                    'current_step' => 'manual_review',
                    'status_timeline' => $statusTimeline,
                ],
            ],
            'pending_review',
        );

        return response()->json([
            'transfer' => $this->serializeTransfer($tx),
            'transaction' => [
                'reference' => $tx->tx_ref,
                'amount' => (float) $tx->amount,
                'fee' => (float) $tx->fee,
                'total_debit' => $totalDebit,
                'currency' => (string) $tx->currency,
                'status' => strtoupper((string) $tx->status),
                'created_at' => optional($tx->created_at)?->toIso8601String(),
            ],
            'wallet' => [
                'new_balance' => (float) $this->walletFlow->displayBalance($wallet->fresh(), (string) $tx->currency),
            ],
            'saved_beneficiary' => $savedBeneficiary instanceof BankBeneficiary
                ? $this->serializeBeneficiary($savedBeneficiary)
                : null,
        ]);
    }

    public function history(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = $request->user()->transactions()
            ->where('type', 'bank_transfer')
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['search'])) {
            $search = trim((string) $validated['search']);
            $term = '%'.strtolower($search).'%';
            $accountNumberHash = $this->pii->identifierHash($search);
            $query->where(function ($builder) use ($term, $accountNumberHash): void {
                $builder->whereRaw('LOWER(tx_ref) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(description) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.bank_name"))) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.account_name"))) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.masked_account_number"))) LIKE ?', [$term]);
                if ($accountNumberHash !== null) {
                    $builder->orWhereRaw('JSON_UNQUOTE(JSON_EXTRACT(meta, "$.account_number_hash")) = ?', [$accountNumberHash]);
                }
            });
        }
        $rows = $query->paginate($limit);
        $items = collect($rows->items())->map(fn (Transaction $tx) => $this->serializeTransfer($tx));

        return response()->json([
            'histories' => $items,
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function details(Request $request, string $id): JsonResponse
    {
        $tx = $request->user()->transactions()
            ->where('type', 'bank_transfer')
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)->orWhere('tx_ref', urldecode($id));
            })
            ->firstOrFail();

        return response()->json([
            'transfer' => $this->serializeTransfer($tx),
        ]);
    }

    /**
     * The sender stops a transfer operations have not released yet; the whole amount, fee
     * included, goes back to the balance.
     */
    public function cancel(Request $request, string $id): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $tx = DB::transaction(function () use ($user, $id): Transaction {
            $tx = $user->transactions()
                ->where('type', 'bank_transfer')
                ->where('direction', 'debit')
                ->where(fn ($query) => $query->where('tx_ref', urldecode($id))->orWhere('id', ctype_digit($id) ? (int) $id : 0))
                ->lockForUpdate()
                ->firstOrFail();

            if (strtolower((string) $tx->status) !== 'pending_review') {
                throw ValidationException::withMessages([
                    'transfer' => ['This transfer is already on its way and can no longer be cancelled.'],
                ]);
            }

            $meta = is_array($tx->meta) ? $tx->meta : [];
            $total = (float) ($meta['total_debit'] ?? ((float) $tx->amount + (float) $tx->fee));
            $refund = $this->walletFlow->record(
                $user,
                $this->walletFlow->walletFor($user, (string) $tx->currency),
                'bank_transfer',
                'credit',
                $total,
                min((float) $tx->fee, $total),
                $total,
                'Bank transfer cancelled: '.$tx->tx_ref,
                [
                    'reversal_for' => $tx->tx_ref,
                    'counterparty' => ['type' => 'SYSTEM', 'name' => 'NyZen'],
                ],
                'success',
                idempotencyKey: 'refund:'.$tx->tx_ref,
            );

            $now = now()->toIso8601String();
            $timeline = collect((array) data_get($meta, 'bank_transfer.status_timeline', []))
                ->map(fn ($step) => is_array($step) && ($step['state'] ?? '') === 'active'
                    ? array_merge($step, ['state' => 'failed', 'description' => 'You cancelled this transfer.', 'at' => $now])
                    : $step)
                ->values()
                ->all();
            data_set($meta, 'bank_transfer.status_timeline', $timeline);
            data_set($meta, 'bank_transfer.current_step', 'cancelled');
            $meta['cancelled_at'] = $now;
            $meta['reversal_transaction_ref'] = $refund->tx_ref;

            $tx->update(['status' => 'cancelled', 'meta' => $meta]);

            return $tx->fresh();
        });

        return response()->json([
            'transfer' => $this->serializeTransfer($tx),
            'wallet' => [
                'new_balance' => (float) $this->walletFlow->displayBalance(
                    $this->walletFlow->walletFor($user, (string) $tx->currency),
                    (string) $tx->currency,
                ),
            ],
        ]);
    }

    /** Which bank a sort code, routing number, IFSC, BSB, SWIFT code or IBAN belongs to. */
    public function lookup(Request $request, BankDirectory $directory): JsonResponse
    {
        $validated = $request->validate([
            'country' => ['required', 'string', 'size:2'],
            'field' => ['required', 'string', 'max:40'],
            'value' => ['required', 'string', 'max:64'],
        ]);

        $bank = $directory->lookup(
            (string) $validated['country'],
            (string) $validated['field'],
            (string) $validated['value'],
            $this->availableTransferBanks(),
        );

        if ($bank === null) {
            return response()->json(['message' => 'We could not tell which bank this is.', 'bank' => null], 404);
        }

        return response()->json([
            'bank' => ['name' => $bank['name'], 'branch' => $bank['branch']],
            'bank_name' => $bank['name'],
            'branch' => $bank['branch'],
            'source' => $bank['source'],
        ]);
    }

    /**
     * Whether the name matches the account at the recipient's bank. NyZen has no name-checking
     * service connected yet, so this says so plainly rather than claiming a match.
     */
    public function verifyName(Request $request): JsonResponse
    {
        $request->validate([
            'country' => ['required', 'string', 'size:2'],
            'account_name' => ['required', 'string', 'max:140'],
            'recipient_type' => ['nullable', 'string', 'in:person,business'],
            'details' => ['nullable', 'array'],
        ]);

        return response()->json([
            'result' => 'unavailable',
            'message' => 'The recipient\'s bank name check is not available for this transfer.',
        ]);
    }

    /**
     * Everyone who has paid into this currency's account details, with totals and their latest
     * payments. Payments in carry the payer's name and bank from the bank that sent them.
     */
    public function accountPayers(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'currency' => ['required', 'string', 'between:3,4'],
        ]);
        $currency = strtoupper((string) $validated['currency']);

        $payers = $request->user()->transactions()
            ->where('type', 'deposit')
            ->where('direction', 'credit')
            ->whereRaw('UPPER(currency) = ?', [$currency])
            ->latest('id')
            ->limit(1000)
            ->get()
            ->groupBy(function (Transaction $tx): string {
                $payer = (array) data_get($tx->meta, 'payer', []);

                return strtolower(trim((string) ($payer['account_number_hash'] ?? $payer['name'] ?? 'unknown')));
            })
            ->map(function ($rows, string $key): array {
                /** @var Transaction $latest */
                $latest = $rows->first();
                $payer = (array) data_get($latest->meta, 'payer', []);

                return [
                    'id' => substr(hash('sha256', $key), 0, 16),
                    'name' => (string) ($payer['name'] ?? 'Unknown payer'),
                    'bank' => (string) ($payer['bank'] ?? ''),
                    'rail' => (string) ($payer['rail'] ?? data_get($latest->meta, 'rail', '')),
                    'total' => round((float) $rows->sum('amount'), 2),
                    'count' => $rows->count(),
                    'last_paid_at' => $latest->created_at?->toIso8601String(),
                    'payments' => $rows->take(10)->map(fn (Transaction $tx): array => [
                        'reference' => $tx->tx_ref,
                        'amount' => (float) $tx->amount,
                        'created_at' => $tx->created_at?->toIso8601String(),
                        'rail' => (string) data_get($tx->meta, 'payer.rail', data_get($tx->meta, 'rail', '')),
                    ])->values()->all(),
                ];
            })
            ->sortByDesc('total')
            ->values();

        return response()->json([
            'currency' => $currency,
            'payers' => $payers,
        ]);
    }

    public function accountIndex(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $walletSummary = $this->walletFlow->summarizeWallets($user);
        $activeCurrency = (string) ($walletSummary['active_currency'] ?? 'USD');
        $accounts = UserBankAccount::query()
            ->where('user_id', $user->id)
            ->latest('id')
            ->get()
            ->map(fn (UserBankAccount $item): array => $this->serializeBankAccount($item))
            ->values();
        $eligibility = $this->bankAccountEligibility($user);
        $supportedAccounts = collect($this->walletFlow->supportedBankAccountCurrencies())
            ->map(function (array $item) use ($accounts, $eligibility): array {
                $currency = strtoupper((string) ($item['currency'] ?? 'USD'));
                $existing = $accounts->first(
                    fn (array $account): bool => strtoupper((string) ($account['currency'] ?? '')) === $currency,
                );

                return array_merge($item, [
                    'has_account' => $existing !== null,
                    'existing_account_id' => $existing['id'] ?? null,
                    'existing_status' => $existing['status'] ?? null,
                    'existing_status_label' => $existing['status_label'] ?? null,
                    'can_apply' => $existing === null && (bool) ($eligibility['can_open'] ?? false),
                    'next_action' => $existing !== null ? 'view_account' : ($eligibility['next_action'] ?? 'complete_requirements'),
                ]);
            })
            ->values();
        $defaultAccount = $accounts->first(fn (array $item): bool => (bool) ($item['is_default'] ?? false));

        return response()->json([
            'accounts' => $accounts,
            'supported_accounts' => $supportedAccounts,
            'eligibility' => $eligibility,
            'summary' => [
                'active_currency' => $activeCurrency,
                'active_accounts' => $accounts->filter(
                    fn (array $item): bool => strtolower((string) ($item['status'] ?? '')) === 'active',
                )->count(),
                'total_balance' => (float) ($walletSummary['total_balance'] ?? 0),
                'default_account_id' => $defaultAccount['id'] ?? null,
            ],
            'recent_activity' => $this->accountActivities($user),
        ]);
    }

    public function accountStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'account_name' => ['nullable', 'string', 'max:140'],
            'bank_name' => ['nullable', 'string', 'max:140'],
            'account_number' => ['nullable', 'string', 'max:80'],
            'routing_number' => ['nullable', 'string', 'max:80'],
            'iban' => ['nullable', 'string', 'max:80'],
            'swift_code' => ['nullable', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'between:3,4'],
            'is_default' => ['nullable', 'boolean'],
            'full_name' => ['nullable', 'string', 'max:140'],
            'dob' => ['nullable', 'string', 'max:40'],
            'nationality' => ['nullable', 'string', 'max:80'],
            'address' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:80'],
            'postal_code' => ['nullable', 'string', 'max:40'],
            'country' => ['nullable', 'string', 'max:80'],
            'id_type' => ['nullable', 'string', 'max:80'],
            'id_number' => ['nullable', 'string', 'max:120'],
            'purpose' => ['nullable', 'string', 'max:200'],
            'source_of_funds' => ['nullable', 'string', 'max:200'],
            'monthly_volume' => ['nullable', 'string', 'max:80'],
        ]);
        /** @var User $user */
        $user = $request->user();

        $currency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        if (! in_array($currency, array_column($this->walletFlow->supportedBankAccountCurrencies(), 'currency'), true)) {
            throw ValidationException::withMessages([
                'currency' => ['Selected bank account currency is not supported.'],
            ]);
        }

        $eligibility = $this->bankAccountEligibility($user, $validated);
        if (! (bool) ($eligibility['can_open'] ?? false)) {
            throw ValidationException::withMessages([
                'application' => [
                    (string) ($eligibility['message'] ?? 'Complete the remaining requirements before opening this account.'),
                ],
            ]);
        }

        $existing = UserBankAccount::query()
            ->where('user_id', $user->id)
            ->whereRaw('UPPER(currency) = ?', [$currency])
            ->whereRaw('LOWER(status) != ?', ['closed'])
            ->latest('id')
            ->first();

        if ($existing instanceof UserBankAccount) {
            return response()->json([
                'account' => $this->serializeBankAccount($existing),
                'already_exists' => true,
            ]);
        }

        $template = $this->walletFlow->bankAccountTemplate($currency);
        $setupFee = round((float) ($template['setup_fee'] ?? 0), 2);
        $monthlyFee = round((float) ($template['monthly_fee'] ?? 0), 2);
        $nextMonthlyChargeDate = now()->addMonth()->toDateString();
        $wallet = $this->walletFlow->walletFor($user, $currency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $currency), 2);

        if ($setupFee > 0 && $availableBalance < $setupFee) {
            throw ValidationException::withMessages([
                'balance' => [
                    sprintf(
                        'Insufficient balance. You need %s to cover the setup fee. Your available balance is %s.',
                        number_format($setupFee, 2).' '.$currency,
                        number_format($availableBalance, 2).' '.$currency,
                    ),
                ],
            ]);
        }

        $profileSnapshot = $this->applicationProfileSnapshot($user, $validated, $currency);
        $accountName = trim((string) (
            $validated['account_name']
            ?? $validated['full_name']
            ?? $user->name
            ?? 'NyZen User'
        ));
        $feeTransaction = null;
        try {
            $freshAccount = DB::transaction(function () use (
                $validated,
                $user,
                $currency,
                $template,
                $profileSnapshot,
                $accountName,
                $eligibility,
                $setupFee,
                $monthlyFee,
                $nextMonthlyChargeDate,
                $wallet,
                &$feeTransaction
            ) {
                $shouldBeDefault = ! empty($validated['is_default']) || ! UserBankAccount::query()
                    ->where('user_id', $user->id)
                    ->whereRaw('LOWER(status) != ?', ['closed'])
                    ->exists();

                if (! empty($validated['is_default'])) {
                    UserBankAccount::query()
                        ->where('user_id', $user->id)
                        ->update(['is_default' => false]);
                }

                $account = UserBankAccount::create([
                    'user_id' => $user->id,
                    'account_name' => $accountName !== '' ? $accountName : 'NyZen User',
                    'bank_name' => (string) ($validated['bank_name'] ?? $template['bank_name']),
                    'account_number' => 'pending',
                    'routing_number' => $validated['routing_number'] ?? null,
                    'iban' => $validated['iban'] ?? null,
                    'swift_code' => $validated['swift_code'] ?? (string) ($template['swift_code'] ?? null),
                    'currency' => $currency,
                    'status' => 'active',
                    'is_default' => $shouldBeDefault,
                    'meta' => array_filter([
                        'country' => $validated['country'] ?? ($template['country'] ?? null),
                        'city' => $validated['city'] ?? null,
                        'address' => $validated['address'] ?? null,
                        'postal_code' => $validated['postal_code'] ?? null,
                        'dob' => $validated['dob'] ?? null,
                        'nationality' => $validated['nationality'] ?? null,
                        'id_type' => $validated['id_type'] ?? null,
                        'id_number' => $validated['id_number'] ?? null,
                        'purpose' => $validated['purpose'] ?? null,
                        'source_of_funds' => $validated['source_of_funds'] ?? null,
                        'monthly_volume' => $validated['monthly_volume'] ?? null,
                        'country_code' => $template['country_code'] ?? null,
                        'application_snapshot' => $profileSnapshot,
                        'eligibility_snapshot' => $eligibility,
                        'status_label' => 'Active',
                        'billing' => [
                            'setup_fee' => $setupFee,
                            'monthly_fee' => $monthlyFee,
                            'next_monthly_charge_date' => $nextMonthlyChargeDate,
                            'setup_fee_charged_at' => $setupFee > 0 ? now()->toIso8601String() : null,
                        ],
                    ], fn ($value) => $value !== null && $value !== ''),
                ]);

                $generated = $this->generateBankAccountIdentity($user->id, $currency, $account->id);
                $resolvedAccountNumber = (string) ($validated['account_number'] ?? $generated['account_number']);
                $account->update(array_merge([
                    'account_number' => $resolvedAccountNumber,
                    'routing_number' => $validated['routing_number'] ?? $generated['routing_number'],
                    'iban' => $validated['iban'] ?? $generated['iban'],
                    'swift_code' => $validated['swift_code'] ?? $generated['swift_code'],
                ], $this->pii->identifier('account_number', $resolvedAccountNumber)));

                if ($setupFee > 0) {
                    $feeTransaction = $this->walletFlow->record(
                        $user,
                        $wallet,
                        'bank_account_setup_fee',
                        'debit',
                        $setupFee,
                        0,
                        -$setupFee,
                        strtoupper($currency).' bank account setup fee',
                        [
                            'account_id' => $account->id,
                            'account_currency' => strtoupper($currency),
                            'counterparty' => [
                                'type' => 'SYSTEM',
                                'name' => 'NyZen Banking',
                            ],
                        ],
                    );
                }

                return $account->fresh();
            });
        } catch (ValidationException $exception) {
            $errors = $exception->errors();
            $balanceMessage = collect($errors)->flatten()->first();
            if (is_string($balanceMessage) && str_contains(strtolower($balanceMessage), 'insufficient balance')) {
                $currentBalance = round($this->walletFlow->displayBalance($wallet->fresh(), $currency), 2);
                throw ValidationException::withMessages([
                    'balance' => [
                        sprintf(
                            'Insufficient balance. You need %s to cover the setup fee. Your available balance is %s.',
                            number_format($setupFee, 2).' '.$currency,
                            number_format($currentBalance, 2).' '.$currency,
                        ),
                    ],
                ]);
            }

            throw $exception;
        }

        $updatedWallet = $wallet->fresh();
        if ($freshAccount instanceof UserBankAccount) {
            $this->notifications->notify(
                $user,
                strtoupper($currency).' bank account ready',
                'Your '.strtoupper($currency).' bank account details are now available in NyZen.',
                [
                    'currency' => strtoupper($currency),
                    'reference' => 'BA-'.$freshAccount->id,
                    'status' => 'active',
                ],
                [
                    'category' => 'system',
                    'type' => 'bank_account_created',
                    'send_push' => true,
                    'send_email' => true,
                ],
            );
        }

        return response()->json([
            'account' => $this->serializeBankAccount($freshAccount),
            'message' => strtoupper($currency).' bank account opened successfully.',
            'eligibility' => $eligibility,
            'fee_summary' => [
                'currency' => strtoupper($currency),
                'setup_fee' => $setupFee,
                'monthly_fee' => $monthlyFee,
                'setup_fee_charged' => $setupFee > 0,
                'next_monthly_charge_date' => $nextMonthlyChargeDate,
                'transaction_reference' => $feeTransaction?->tx_ref,
            ],
            'wallet' => [
                'currency' => strtoupper($currency),
                'new_balance' => $updatedWallet
                    ? $this->walletFlow->displayBalance($updatedWallet, $currency)
                    : $this->walletFlow->displayBalance($wallet, $currency),
            ],
        ]);
    }

    public function accountDetails(Request $request, string $id): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $normalizedLookup = strtoupper(trim($id));
        $account = null;
        $supported = null;

        if (ctype_digit($id)) {
            $account = UserBankAccount::query()
                ->where('user_id', $user->id)
                ->where('id', $id)
                ->firstOrFail();
            $normalizedLookup = strtoupper((string) $account->currency);
        } else {
            $supported = collect($this->walletFlow->supportedBankAccountCurrencies())
                ->first(fn (array $item): bool => strtoupper((string) ($item['currency'] ?? '')) === $normalizedLookup);

            if (! $supported) {
                abort(404);
            }

            $account = UserBankAccount::query()
                ->where('user_id', $user->id)
                ->whereRaw('UPPER(currency) = ?', [$normalizedLookup])
                ->whereRaw('LOWER(status) != ?', ['closed'])
                ->latest('id')
                ->first();
        }

        $payloadAccount = $account instanceof UserBankAccount ? $this->serializeBankAccount($account) : null;
        $activityCurrency = $account instanceof UserBankAccount ? (string) $account->currency : $normalizedLookup;
        $supportedAccount = $supported ?? collect($this->walletFlow->supportedBankAccountCurrencies())
            ->first(fn (array $item): bool => strtoupper((string) ($item['currency'] ?? '')) === $activityCurrency);

        return response()->json([
            'account' => $payloadAccount,
            'supported_account' => $supportedAccount,
            'eligibility' => $this->bankAccountEligibility($user),
            'activity' => $this->accountActivities($user, $activityCurrency),
        ]);
    }

    public function accountSetDefault(Request $request, string $id): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $account = UserBankAccount::query()
            ->where('user_id', $user->id)
            ->where('id', $id)
            ->whereRaw('LOWER(status) != ?', ['closed'])
            ->firstOrFail();

        UserBankAccount::query()
            ->where('user_id', $user->id)
            ->update(['is_default' => false]);

        $account->update(['is_default' => true]);

        $this->notifications->notify(
            $user,
            strtoupper((string) $account->currency).' account set as default',
            'Your '.strtoupper((string) $account->currency).' bank account is now your default receiving account.',
            [
                'currency' => strtoupper((string) $account->currency),
                'reference' => 'BA-'.$account->id,
                'status' => 'default',
            ],
            [
                'category' => 'system',
                'type' => 'bank_account_defaulted',
                'send_push' => true,
            ],
        );

        return response()->json([
            'ok' => true,
            'account' => $this->serializeBankAccount($account->fresh()),
        ]);
    }

    public function accountPayDue(Request $request, string $id): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $account = UserBankAccount::query()
            ->where('user_id', $user->id)
            ->where('id', $id)
            ->whereIn('status', ['payment_due', 'suspended'])
            ->firstOrFail();

        $result = $this->billing->retryNow($account);

        return response()->json([
            'ok' => in_array($result['status'], ['charged', 'active'], true),
            'status' => $result['status'],
            'message' => $result['message'],
            'account' => $this->serializeBankAccount($result['account']),
        ]);
    }

    public function beneficiariesIndex(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'search' => ['nullable', 'string', 'max:120'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
        ]);

        $query = BankBeneficiary::query()
            ->where('user_id', $request->user()->id)
            ->where('is_active', true)
            ->latest('id');
        if (! empty($validated['search'])) {
            $search = trim((string) $validated['search']);
            $term = '%'.strtolower($search).'%';
            $accountNumberHash = $this->pii->identifierHash($search);
            $query->where(function ($builder) use ($term, $accountNumberHash): void {
                $builder->whereRaw('LOWER(beneficiary_name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(bank_name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(account_number) LIKE ?', [$term]);
                if ($accountNumberHash !== null) {
                    $builder->orWhere('account_number_hash', $accountNumberHash);
                }
            });
        }

        $limit = (int) ($validated['limit'] ?? 100);
        $rows = $query->limit($limit)->get()->values();

        return response()->json([
            'beneficiaries' => $rows->map(fn (BankBeneficiary $item): array => $this->serializeBeneficiary($item))->values(),
            'pagination' => [
                'total' => $rows->count(),
            ],
        ]);
    }

    public function beneficiariesStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'beneficiary_name' => ['nullable', 'string', 'max:140'],
            'nickname' => ['nullable', 'string', 'max:140'],
            'account_name' => ['nullable', 'string', 'max:140'],
            'bank_name' => ['required', 'string', 'max:140'],
            'account_number' => ['required', 'string', 'max:80'],
            'bank_code' => ['nullable', 'string', 'max:80'],
            'swift_code' => ['nullable', 'string', 'max:80'],
            'routing_number' => ['nullable', 'string', 'max:80'],
            'country_code' => ['nullable', 'string', 'size:2'],
        ]);

        $displayName = trim((string) (
            $validated['beneficiary_name']
            ?? $validated['nickname']
            ?? $validated['account_name']
            ?? ''
        ));
        if ($displayName === '') {
            throw ValidationException::withMessages([
                'beneficiary_name' => ['Beneficiary name is required.'],
            ]);
        }

        $item = $this->upsertBeneficiary($request->user(), [
            'beneficiary_name' => $displayName,
            'account_name' => trim((string) ($validated['account_name'] ?? '')) ?: $displayName,
            'bank_name' => trim((string) $validated['bank_name']),
            'account_number' => trim((string) $validated['account_number']),
            'bank_code' => trim((string) ($validated['bank_code'] ?? '')),
            'swift_code' => trim((string) ($validated['swift_code'] ?? '')),
            'routing_number' => trim((string) ($validated['routing_number'] ?? '')),
            'country_code' => strtoupper(trim((string) ($validated['country_code'] ?? ''))),
            'nickname' => trim((string) ($validated['nickname'] ?? '')),
        ]);

        return response()->json([
            'beneficiary' => $this->serializeBeneficiary($item),
        ]);
    }

    public function beneficiaryDelete(Request $request, string $id): JsonResponse
    {
        $item = BankBeneficiary::query()
            ->where('user_id', $request->user()->id)
            ->where('id', $id)
            ->firstOrFail();
        $item->update([
            'is_active' => false,
        ]);

        return response()->json([
            'ok' => true,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBankAccount(UserBankAccount $account): array
    {
        $meta = is_array($account->meta) ? $account->meta : [];
        $template = $this->walletFlow->bankAccountTemplate((string) $account->currency);
        $maskedAccountNumber = $this->maskAccountNumber((string) $account->account_number);
        $accountNumberLast4 = $account->account_number_last4 ?: (substr((string) $account->account_number, -4) ?: null);
        $wallet = $this->walletFlow->walletFor($account->user);
        $sourceCurrency = strtoupper((string) $wallet->currency);
        $balance = $this->walletFlow->convertAmount(
            (float) $wallet->balance,
            $sourceCurrency,
            strtoupper((string) $account->currency),
        );
        $status = strtolower((string) $account->status);
        $statusLabel = match ($status) {
            'active' => 'Active',
            'closed' => 'Closed',
            'pending', 'pending_review' => 'Pending Review',
            'payment_due' => 'Payment Due',
            default => ucfirst(str_replace('_', ' ', $status)),
        };

        $resolvedCurrency = strtoupper((string) $account->currency);

        return [
            'id' => $account->id,
            'account_name' => $account->account_name,
            'accountName' => $account->account_name,
            'bank_name' => $account->bank_name,
            'bank' => $account->bank_name,
            'account_number' => $account->account_number,
            'accountNumber' => $account->account_number,
            'masked_account_number' => $maskedAccountNumber,
            'maskedAccountNumber' => $maskedAccountNumber,
            'account_number_last4' => $accountNumberLast4,
            'accountNumberLast4' => $accountNumberLast4,
            'routing_number' => $account->routing_number,
            'routing' => $account->routing_number,
            'iban' => $resolvedCurrency === 'BDT' ? null : $account->iban,
            'swift_code' => $account->swift_code,
            'swift' => $account->swift_code,
            'currency' => $resolvedCurrency,
            'status' => $account->status,
            'status_label' => $statusLabel,
            'is_default' => (bool) $account->is_default,
            'account_ready' => trim((string) $account->account_number) !== '' && trim((string) $account->account_number) !== 'pending',
            'can_set_default' => strtolower((string) $account->status) === 'active' && ! $account->is_default,
            'country' => (string) ($meta['country'] ?? $template['country'] ?? 'Global'),
            'country_code' => (string) ($meta['country_code'] ?? $template['country_code'] ?? ''),
            'bank_address' => (string) ($meta['bank_address'] ?? $template['bank_address'] ?? ''),
            'account_type' => (string) ($meta['account_type'] ?? $template['account_type'] ?? 'Checking'),
            'opened_at' => optional($account->created_at)?->toDateString(),
            'openedAt' => optional($account->created_at)?->toDateString(),
            'balance' => $balance,
            'setup_fee' => (float) ($template['setup_fee'] ?? 0),
            'monthly_fee' => (float) ($template['monthly_fee'] ?? 0),
            'transfer_fee_label' => (string) ($template['transfer_fee_label'] ?? 'From 1%'),
            'next_monthly_charge_date' => (string) (($meta['billing']['next_monthly_charge_date'] ?? '')),
            'payment_due_amount' => (float) (($meta['billing']['payment_due_amount'] ?? 0)),
            'payment_due_currency' => (string) (($meta['billing']['payment_due_currency'] ?? strtoupper((string) $account->currency))),
            'payment_due_since' => (string) (($meta['billing']['payment_due_since'] ?? '')),
            'grace_expires_at' => (string) (($meta['billing']['grace_expires_at'] ?? '')),
            'closure_date' => (string) (($meta['billing']['closure_date'] ?? '')),
            'meta' => $meta,
        ];
    }

    /**
     * @return array<string, string|null>
     */
    private function generateBankAccountIdentity(int $userId, string $currency, int $accountId): array
    {
        $resolvedCurrency = strtoupper($currency);
        $numericSeed = preg_replace('/\D/', '', hash('sha256', $userId.'|'.$resolvedCurrency.'|'.$accountId)) ?: '0';
        $numericSeed = str_pad($numericSeed, 24, '0');

        return match ($resolvedCurrency) {
            'GBP' => [
                'account_number' => 'GB-'.substr($numericSeed, 0, 10),
                'routing_number' => substr($numericSeed, 10, 2).'-'.substr($numericSeed, 12, 2).'-'.substr($numericSeed, 14, 2),
                'iban' => 'GB33RBKU'.substr($numericSeed, 0, 14),
                'swift_code' => 'RBKUGB2L',
            ],
            'BDT' => [
                'account_number' => 'BD-'.substr($numericSeed, 0, 10),
                'routing_number' => substr($numericSeed, 10, 4).'-'.substr($numericSeed, 14, 4),
                'iban' => null,
                'swift_code' => 'DHAKBDDH',
            ],
            default => [
                'account_number' => 'US-'.substr($numericSeed, 0, 10),
                'routing_number' => '021'.substr($numericSeed, 10, 6),
                'iban' => 'US81CMNB'.substr($numericSeed, 0, 12),
                'swift_code' => 'CMNBUS33',
            ],
        };
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function bankAccountEligibility(User $user, array $payload = []): array
    {
        $hasApplicationPayload = $payload !== [];
        $kycStatus = KycSubmission::effectiveStatusForUser((int) $user->id);

        $fullName = trim((string) ($payload['full_name'] ?? $user->name ?? ''));
        $nationality = trim((string) ($payload['nationality'] ?? ''));
        $address = trim((string) ($payload['address'] ?? $user->address ?? ''));
        $city = trim((string) ($payload['city'] ?? $user->city ?? ''));
        $postalCode = trim((string) ($payload['postal_code'] ?? $user->zip ?? ''));
        $country = trim((string) ($payload['country'] ?? $user->country_code ?? ''));
        $hasEmail = trim((string) $user->email) !== '';

        $missing = [];
        if ($fullName === '') {
            $missing[] = 'full_name';
        }
        if (! $hasEmail) {
            $missing[] = 'email';
        }
        if ($address === '') {
            $missing[] = 'address';
        }
        if ($city === '') {
            $missing[] = 'city';
        }
        if ($postalCode === '') {
            $missing[] = 'postal_code';
        }
        if ($country === '') {
            $missing[] = 'country';
        }
        if ($hasApplicationPayload && $nationality === '') {
            $missing[] = 'nationality';
        }

        $kycApproved = KycSubmission::isApprovedStatus($kycStatus);
        $profileReady = $missing === [];
        $canOpen = $kycApproved && $profileReady;

        $nextAction = $canOpen
            ? 'open_account'
            : (! $kycApproved ? 'complete_kyc' : 'complete_profile');

        $message = $canOpen
            ? 'Your main KYC and profile are complete. You can open your bank account now.'
            : (! $kycApproved
                ? 'Complete your main NyZen KYC verification before opening a bank account.'
                : 'Complete the remaining profile fields before opening a bank account.');

        return [
            'can_open' => $canOpen,
            'kyc_status' => $kycStatus,
            'profile_ready' => $profileReady,
            'missing_fields' => $missing,
            'next_action' => $nextAction,
            'message' => $message,
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function applicationProfileSnapshot(User $user, array $validated, string $currency): array
    {
        return [
            'currency' => strtoupper($currency),
            'full_name' => trim((string) ($validated['full_name'] ?? $user->name ?? '')),
            'email' => trim((string) ($user->email ?? '')),
            'mobile' => trim((string) ($user->phone ?? '')),
            'dob' => trim((string) ($validated['dob'] ?? '')),
            'nationality' => trim((string) ($validated['nationality'] ?? '')),
            'address' => trim((string) ($validated['address'] ?? $user->address ?? '')),
            'city' => trim((string) ($validated['city'] ?? $user->city ?? '')),
            'postal_code' => trim((string) ($validated['postal_code'] ?? $user->zip ?? '')),
            'country' => trim((string) ($validated['country'] ?? $user->country_code ?? '')),
            'id_type' => trim((string) ($validated['id_type'] ?? '')),
            'id_number' => trim((string) ($validated['id_number'] ?? '')),
            'purpose' => trim((string) ($validated['purpose'] ?? '')),
            'source_of_funds' => trim((string) ($validated['source_of_funds'] ?? '')),
            'monthly_volume' => trim((string) ($validated['monthly_volume'] ?? '')),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function accountActivities(User $user, ?string $currency = null, int $limit = 8): array
    {
        $normalizedCurrency = strtoupper(trim((string) ($currency ?? '')));
        $items = [];

        $accounts = UserBankAccount::query()
            ->where('user_id', $user->id)
            ->when(
                $normalizedCurrency !== '',
                fn ($query) => $query->whereRaw('UPPER(currency) = ?', [$normalizedCurrency]),
            )
            ->latest('id')
            ->limit($limit)
            ->get();

        foreach ($accounts as $account) {
            $status = strtolower((string) $account->status) === 'closed' ? 'closed' : 'opened';
            $items[] = [
                'id' => 'account-'.$account->id.'-'.$status,
                'type' => $status === 'closed' ? 'bank_account_closed' : 'bank_account_opened',
                'title' => strtoupper((string) $account->currency).' account '.($status === 'closed' ? 'closed' : 'opened'),
                'subtitle' => (string) $account->bank_name,
                'currency' => strtoupper((string) $account->currency),
                'amount' => null,
                'status' => strtoupper((string) $account->status),
                'created_at' => optional($account->updated_at ?? $account->created_at)?->toIso8601String(),
            ];
        }

        $transfers = Transaction::query()
            ->where('user_id', $user->id)
            ->where('type', 'bank_transfer')
            ->when(
                $normalizedCurrency !== '',
                fn ($query) => $query->whereRaw('UPPER(currency) = ?', [$normalizedCurrency]),
            )
            ->latest('id')
            ->limit($limit)
            ->get();

        foreach ($transfers as $tx) {
            $meta = is_array($tx->meta) ? $tx->meta : [];
            $items[] = [
                'id' => 'transfer-'.$tx->id,
                'type' => 'bank_transfer',
                'title' => 'Bank transfer',
                'subtitle' => (string) ($meta['bank_name'] ?? $meta['account_name'] ?? 'External bank'),
                'currency' => strtoupper((string) $tx->currency),
                'amount' => (float) $tx->amount,
                'status' => strtoupper((string) $tx->status),
                'created_at' => optional($tx->created_at)?->toIso8601String(),
            ];
        }

        usort($items, static fn (array $left, array $right): int => strcmp(
            (string) ($right['created_at'] ?? ''),
            (string) ($left['created_at'] ?? ''),
        ));

        return array_slice($items, 0, $limit);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeTransfer(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];
        $transferTypeLabel = trim((string) ($meta['transfer_type_label'] ?? ucfirst(str_replace('_', ' ', (string) ($meta['transfer_type'] ?? 'standard')))));
        $bankName = trim((string) ($meta['bank_name'] ?? ''));
        $accountName = trim((string) ($meta['account_name'] ?? ''));
        $maskedAccountNumber = trim((string) ($meta['masked_account_number'] ?? $this->maskAccountNumber((string) ($meta['account_number'] ?? ''))));
        $status = strtolower((string) $tx->status);
        $sourceCurrency = strtoupper((string) ($meta['source_currency'] ?? $tx->currency));
        $payoutCurrency = strtoupper((string) ($meta['payout_currency'] ?? $sourceCurrency));
        $statusText = match ($status) {
            'success', 'completed' => 'Completed',
            'pending_review' => 'Pending Review',
            'pending', 'processing' => 'Processing',
            'failed', 'rejected' => 'Failed',
            'cancelled' => 'Cancelled',
            default => ucfirst(str_replace('_', ' ', $status)),
        };
        $details = trim(implode(' | ', array_filter([
            $accountName !== '' ? $accountName : null,
            $bankName !== '' ? $bankName : null,
            $transferTypeLabel !== '' ? $transferTypeLabel : null,
        ])));

        return [
            'id' => $tx->id,
            'reference' => $tx->tx_ref,
            'trx' => $tx->tx_ref,
            'trx_type' => '-',
            'remark' => 'bank_transfer',
            'amount' => (float) $tx->amount,
            'source_amount' => (float) ($meta['source_amount'] ?? $tx->amount),
            'fee' => (float) $tx->fee,
            'source_fee' => (float) ($meta['source_fee'] ?? $tx->fee),
            'charge' => (float) $tx->fee,
            'total_amount' => (float) ($meta['total_debit'] ?? ((float) $tx->amount + (float) $tx->fee)),
            'source_total_debit' => (float) ($meta['total_debit'] ?? ((float) $tx->amount + (float) $tx->fee)),
            'payout_amount' => (float) ($meta['payout_amount'] ?? $tx->amount),
            'payout_fee' => (float) ($meta['payout_fee'] ?? $tx->fee),
            'payout_total' => (float) ($meta['payout_total'] ?? ((float) $tx->amount + (float) $tx->fee)),
            'recipient_gets' => (float) ($meta['recipient_gets'] ?? ($meta['payout_amount'] ?? $tx->amount)),
            'net_amount' => (float) $tx->net_amount,
            'currency' => $sourceCurrency,
            'source_currency' => $sourceCurrency,
            'payout_currency' => $payoutCurrency,
            'conversion_applied' => (bool) ($meta['conversion_applied'] ?? false),
            'fx_rate' => (float) ($meta['fx_rate'] ?? 1),
            'fx_label' => (string) ($meta['fx_label'] ?? ''),
            'status' => $tx->status,
            'status_text' => $statusText,
            // Until operations release it, the transfer has not left NyZen and can be stopped.
            'can_cancel' => $status === 'pending_review',
            'direction' => $tx->direction,
            'bank_name' => $bankName !== '' ? $bankName : null,
            'bank_code' => $meta['bank_code'] ?? null,
            'country_code' => $meta['country_code'] ?? null,
            'swift_code' => $meta['swift_code'] ?? null,
            'account_number' => $maskedAccountNumber !== '' ? $maskedAccountNumber : null,
            'account_number_last4' => $meta['account_number_last4'] ?? null,
            'masked_account_number' => $maskedAccountNumber !== '' ? $maskedAccountNumber : null,
            'account_name' => $accountName !== '' ? $accountName : null,
            'transfer_type' => $meta['transfer_type'] ?? 'standard',
            'transfer_type_label' => $transferTypeLabel,
            'settlement_eta' => $meta['settlement_eta'] ?? null,
            'beneficiary_id' => $meta['beneficiary_id'] ?? null,
            'details' => $details !== '' ? $details : 'Bank transfer',
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->diffForHumans(),
            'note' => $meta['note'] ?? $tx->description,
            'reference_note' => $meta['reference_note'] ?? null,
            'source' => $meta['bank_transfer']['source'] ?? null,
            'quote' => $meta['bank_transfer']['fee_quote'] ?? null,
            'timeline' => $meta['bank_transfer']['status_timeline'] ?? [],
            'other_data' => [
                'title' => 'Bank Transfer',
                'subtitle' => $details !== '' ? $details : $statusText,
                'note' => $meta['note'] ?? $tx->description,
            ],
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function availableTransferBanks(?string $currency = null): array
    {
        $resolvedCurrency = $currency !== null ? strtoupper($currency) : null;
        $catalog = ServiceCatalogItem::query()
            ->where('module', 'banking')
            ->where('category', 'bank')
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get()
            ->map(function (ServiceCatalogItem $item) use ($resolvedCurrency): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $currencyCode = strtoupper((string) ($meta['currency'] ?? $resolvedCurrency));
                $countryCode = strtoupper((string) ($meta['country_code'] ?? $meta['country'] ?? 'US'));
                $bankCode = strtoupper((string) ($meta['code'] ?? $meta['bank_code'] ?? substr(preg_replace('/[^A-Z]/', '', strtoupper($item->title)), 0, 4)));

                return [
                    'id' => (string) ($meta['id'] ?? $item->id),
                    'name' => $item->title,
                    'code' => $bankCode,
                    'country' => (string) ($meta['country_name'] ?? $meta['country'] ?? $countryCode),
                    'country_code' => $countryCode,
                    'currency' => $currencyCode,
                    'swift_code' => strtoupper((string) ($meta['swift_code'] ?? '')),
                ];
            })
            ->values();
        $merged = collect([...$catalog->all(), ...$this->fallbackTransferBanks()])
            ->filter(function (array $item) use ($resolvedCurrency): bool {
                if ($resolvedCurrency === null) {
                    return true;
                }

                return strtoupper((string) ($item['currency'] ?? '')) === $resolvedCurrency;
            })
            ->unique(fn (array $item): string => strtoupper(trim((string) ($item['currency'] ?? '')))
                .'|'
                .strtoupper(trim((string) ($item['country_code'] ?? '')))
                .'|'
                .strtoupper(trim((string) ($item['code'] ?? $item['name'] ?? ''))))
            ->values();

        return $merged->all();
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function fallbackTransferBanks(): array
    {
        return [
            ['id' => 'usd-community-bank', 'name' => 'Community Bank', 'code' => 'CMNB', 'country' => 'United States', 'country_code' => 'US', 'currency' => 'USD', 'swift_code' => 'CMNBUS33'],
            ['id' => 'usd-partner-bank', 'name' => 'Partner Bank', 'code' => 'PBNK', 'country' => 'United States', 'country_code' => 'US', 'currency' => 'USD', 'swift_code' => 'PBNKUS44'],
            ['id' => 'gbp-royal-bank', 'name' => 'Royal Bank', 'code' => 'RBKU', 'country' => 'United Kingdom', 'country_code' => 'GB', 'currency' => 'GBP', 'swift_code' => 'RBKUGB2L'],
            ['id' => 'bdt-dhaka-bank', 'name' => 'Dhaka Bank', 'code' => 'DHAK', 'country' => 'Bangladesh', 'country_code' => 'BD', 'currency' => 'BDT', 'swift_code' => 'DHAKBDDH'],
            ['id' => 'bdt-brac-bank', 'name' => 'BRAC Bank', 'code' => 'BRAC', 'country' => 'Bangladesh', 'country_code' => 'BD', 'currency' => 'BDT', 'swift_code' => 'BRAKBDDH'],
            ['id' => 'bdt-dutch-bangla-bank', 'name' => 'Dutch-Bangla Bank', 'code' => 'DBBL', 'country' => 'Bangladesh', 'country_code' => 'BD', 'currency' => 'BDT', 'swift_code' => 'DBBLBDDH'],
            ['id' => 'bdt-eastern-bank', 'name' => 'Eastern Bank', 'code' => 'EBL', 'country' => 'Bangladesh', 'country_code' => 'BD', 'currency' => 'BDT', 'swift_code' => 'EBLDBDDH'],
            ['id' => 'bdt-islami-bank', 'name' => 'Islami Bank Bangladesh', 'code' => 'IBBL', 'country' => 'Bangladesh', 'country_code' => 'BD', 'currency' => 'BDT', 'swift_code' => 'IBBLBDDH'],
            ['id' => 'bdt-city-bank', 'name' => 'The City Bank', 'code' => 'CITY', 'country' => 'Bangladesh', 'country_code' => 'BD', 'currency' => 'BDT'],
            ['id' => 'bdt-sonali-bank', 'name' => 'Sonali Bank', 'code' => 'SONA', 'country' => 'Bangladesh', 'country_code' => 'BD', 'currency' => 'BDT'],
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function transferTypeCatalog(string $currency): array
    {
        $resolvedCurrency = strtoupper($currency);
        $config = match ($resolvedCurrency) {
            'BDT' => [
                ['code' => 'standard', 'label' => 'Standard', 'description' => 'Regular domestic payout.', 'settlement_eta' => 'Same day', 'base_fee' => 25, 'percent_fee' => 0.0015, 'min_amount' => 100, 'max_amount' => 500000],
                ['code' => 'priority', 'label' => 'Priority', 'description' => 'Faster bank settlement.', 'settlement_eta' => 'Within 1 hour', 'base_fee' => 45, 'percent_fee' => 0.0025, 'min_amount' => 100, 'max_amount' => 500000],
                ['code' => 'international', 'label' => 'International', 'description' => 'Cross-border payout with compliance checks.', 'settlement_eta' => '1-2 business days', 'base_fee' => 650, 'percent_fee' => 0.006, 'min_amount' => 500, 'max_amount' => 1000000],
            ],
            'GBP' => [
                ['code' => 'standard', 'label' => 'Standard', 'description' => 'Regular GBP bank payout.', 'settlement_eta' => 'Same day', 'base_fee' => 0.65, 'percent_fee' => 0.0015, 'min_amount' => 5, 'max_amount' => 5000],
                ['code' => 'priority', 'label' => 'Priority', 'description' => 'Faster GBP transfer.', 'settlement_eta' => 'Within 1 hour', 'base_fee' => 1.10, 'percent_fee' => 0.0025, 'min_amount' => 5, 'max_amount' => 10000],
                ['code' => 'international', 'label' => 'International', 'description' => 'Cross-border GBP transfer.', 'settlement_eta' => '1-2 business days', 'base_fee' => 4.00, 'percent_fee' => 0.006, 'min_amount' => 10, 'max_amount' => 15000],
            ],
            default => [
                ['code' => 'standard', 'label' => 'Standard', 'description' => 'Regular bank transfer with same-day settlement.', 'settlement_eta' => 'Same day', 'base_fee' => 0.75, 'percent_fee' => 0.0015, 'min_amount' => 5, 'max_amount' => 5000],
                ['code' => 'priority', 'label' => 'Priority', 'description' => 'Higher priority payout for urgent transfers.', 'settlement_eta' => 'Within 1 hour', 'base_fee' => 1.25, 'percent_fee' => 0.0025, 'min_amount' => 5, 'max_amount' => 10000],
                ['code' => 'international', 'label' => 'International', 'description' => 'Cross-border payout with compliance checks.', 'settlement_eta' => '1-2 business days', 'base_fee' => 6.00, 'percent_fee' => 0.006, 'min_amount' => 10, 'max_amount' => 25000],
            ],
        };

        return array_map(function (array $row) use ($resolvedCurrency): array {
            $row['currency'] = $resolvedCurrency;

            return $row;
        }, $config);
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function buildTransferQuote(User $user, array $validated, bool $enforceBalance): array
    {
        $sourceCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2);
        $payoutAmount = round((float) ($validated['amount'] ?? 0), 2);
        $beneficiary = $this->resolveTransferBeneficiary($user, $validated, $sourceCurrency);
        $payoutCurrency = strtoupper((string) ($beneficiary['currency'] ?? $beneficiary['bank']['currency'] ?? $sourceCurrency));
        $transferType = $this->resolveTransferType((string) ($validated['transfer_type'] ?? ''), $payoutCurrency);

        if ($payoutAmount < (float) ($transferType['min_amount'] ?? 0) || $payoutAmount > (float) ($transferType['max_amount'] ?? INF)) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Amount must be between %s and %s %s for %s transfers.',
                        number_format((float) ($transferType['min_amount'] ?? 0), 2),
                        number_format((float) ($transferType['max_amount'] ?? 0), 2),
                        $payoutCurrency,
                        strtolower((string) ($transferType['label'] ?? 'bank')),
                    ),
                ],
            ]);
        }

        $payoutFee = round(max(
            (float) ($transferType['base_fee'] ?? 0),
            $payoutAmount * (float) ($transferType['percent_fee'] ?? 0),
        ), 2);
        $sourceAmount = round($this->walletFlow->convertAmount($payoutAmount, $payoutCurrency, $sourceCurrency), 2);
        $sourceFee = round($this->walletFlow->convertAmount($payoutFee, $payoutCurrency, $sourceCurrency), 2);
        $totalDebit = round($sourceAmount + $sourceFee, 2);
        $postTransferBalance = round($availableBalance - $totalDebit, 2);
        $conversionApplied = $sourceCurrency !== $payoutCurrency;
        $fxRate = round($this->walletFlow->convertAmount(1, $sourceCurrency, $payoutCurrency), 8);

        if ($enforceBalance && $postTransferBalance < 0) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. Recipient payout is %s %s, but total wallet debit will be %s %s. Your available balance is %s %s.',
                        number_format($payoutAmount, 2),
                        $payoutCurrency,
                        number_format($totalDebit, 2),
                        $sourceCurrency,
                        number_format($availableBalance, 2),
                        $sourceCurrency,
                    ),
                ],
            ]);
        }

        $defaultReceivingAccount = UserBankAccount::query()
            ->where('user_id', $user->id)
            ->whereRaw('UPPER(currency) = ?', [$sourceCurrency])
            ->whereRaw('LOWER(status) = ?', ['active'])
            ->orderByDesc('is_default')
            ->latest('id')
            ->first();

        return [
            'wallet' => $wallet,
            'bank' => $beneficiary['bank'],
            'beneficiary' => $beneficiary,
            'source' => [
                'wallet' => [
                    'currency' => $sourceCurrency,
                    'available_balance' => $availableBalance,
                    'post_transfer_balance' => max(0, $postTransferBalance),
                ],
                'default_receiving_account' => $defaultReceivingAccount instanceof UserBankAccount
                    ? $this->serializeBankAccount($defaultReceivingAccount)
                    : null,
            ],
            'transfer_type' => $transferType,
            'quote' => [
                'currency' => $sourceCurrency,
                'source_currency' => $sourceCurrency,
                'payout_currency' => $payoutCurrency,
                'amount' => $sourceAmount,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'base_fee' => (float) ($transferType['base_fee'] ?? 0),
                'percent_fee' => (float) ($transferType['percent_fee'] ?? 0),
                'total_debit' => $totalDebit,
                'available_balance' => $availableBalance,
                'post_transfer_balance' => max(0, $postTransferBalance),
                'recipient_gets' => $payoutAmount,
                'payout_amount' => $payoutAmount,
                'payout_fee' => $payoutFee,
                'payout_total' => round($payoutAmount + $payoutFee, 2),
                'conversion_applied' => $conversionApplied,
                'fx_rate' => $fxRate,
                'fx_label' => $conversionApplied
                    ? sprintf('1 %s = %s %s', $sourceCurrency, number_format($fxRate, 4), $payoutCurrency)
                    : sprintf('No currency conversion required. %s payout and debit are the same.', $payoutCurrency),
                'settlement_eta' => (string) ($transferType['settlement_eta'] ?? 'Same day'),
                'fee_note' => $conversionApplied
                    ? sprintf(
                        '%s + %s%% payout fee applied in %s, then converted to %s for wallet debit.',
                        number_format((float) ($transferType['base_fee'] ?? 0), 2).' '.$payoutCurrency,
                        number_format(((float) ($transferType['percent_fee'] ?? 0)) * 100, 2),
                        $payoutCurrency,
                        $sourceCurrency,
                    )
                    : sprintf(
                        '%s + %s%% applied to this transfer.',
                        number_format((float) ($transferType['base_fee'] ?? 0), 2).' '.$payoutCurrency,
                        number_format(((float) ($transferType['percent_fee'] ?? 0)) * 100, 2),
                    ),
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function resolveTransferBeneficiary(User $user, array $validated, string $currency): array
    {
        $savedBeneficiary = null;
        if (! empty($validated['beneficiary_id'])) {
            $savedBeneficiary = BankBeneficiary::query()
                ->where('user_id', $user->id)
                ->where('is_active', true)
                ->where('id', $validated['beneficiary_id'])
                ->firstOrFail();
        }

        $bank = null;
        if (! empty($validated['bank_id'])) {
            $bank = collect($this->availableTransferBanks())
                ->first(fn (array $item): bool => (string) ($item['id'] ?? '') === (string) $validated['bank_id']);
        }

        $bankName = trim((string) ($validated['bank_name'] ?? $savedBeneficiary?->bank_name ?? ($bank['name'] ?? '')));
        $accountNumber = trim((string) ($validated['account_number'] ?? $savedBeneficiary?->account_number ?? ''));
        $accountName = trim((string) (
            $validated['account_name']
            ?? data_get($savedBeneficiary?->meta, 'account_name')
            ?? $savedBeneficiary?->beneficiary_name
            ?? ''
        ));

        if ($bankName === '') {
            throw ValidationException::withMessages([
                'bank_name' => ['Select a bank to continue.'],
            ]);
        }

        if ($accountNumber === '') {
            throw ValidationException::withMessages([
                'account_number' => ['Account number is required.'],
            ]);
        }

        if ($accountName === '') {
            throw ValidationException::withMessages([
                'account_name' => ['Account name is required.'],
            ]);
        }

        $routingNumber = trim((string) ($validated['routing_number'] ?? data_get($savedBeneficiary?->meta, 'routing_number') ?? ''));
        $nickname = trim((string) ($validated['beneficiary_nickname'] ?? data_get($savedBeneficiary?->meta, 'nickname') ?? ''));
        $bankCode = trim((string) ($validated['bank_code'] ?? $savedBeneficiary?->bank_code ?? ($bank['code'] ?? '')));
        $swiftCode = trim((string) ($validated['swift_code'] ?? $savedBeneficiary?->swift_code ?? ($bank['swift_code'] ?? '')));
        $countryCode = strtoupper(trim((string) ($validated['country_code'] ?? $savedBeneficiary?->country_code ?? ($bank['country_code'] ?? ''))));
        $supportedCurrencies = array_column($this->walletFlow->supportedBankAccountCurrencies(), 'currency');
        $bankCurrency = strtoupper(trim((string) (
            $validated['payout_currency']
            ?? data_get($savedBeneficiary?->meta, 'currency')
            ?? ($bank['currency'] ?? $currency)
        )));
        if (! in_array($bankCurrency, $supportedCurrencies, true)) {
            $bankCurrency = strtoupper($currency);
        }

        $resolvedBank = $bank ?? [
            'id' => null,
            'name' => $bankName,
            'code' => $bankCode,
            'country' => $countryCode,
            'country_code' => $countryCode,
            'currency' => $bankCurrency,
            'swift_code' => $swiftCode,
        ];

        return [
            'id' => $savedBeneficiary?->id,
            'beneficiary_name' => trim((string) ($savedBeneficiary?->beneficiary_name ?? ($nickname !== '' ? $nickname : $accountName))),
            'nickname' => $nickname,
            'bank_name' => $bankName,
            'bank_code' => $bankCode,
            'country_code' => $countryCode,
            'swift_code' => $swiftCode,
            'account_name' => $accountName,
            'account_number' => $accountNumber,
            'masked_account_number' => $this->maskAccountNumber($accountNumber),
            'routing_number' => $routingNumber,
            'currency' => $bankCurrency,
            'bank' => $resolvedBank,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function resolveTransferType(string $requestedType, string $currency): array
    {
        $normalized = strtolower(trim($requestedType));
        $catalog = collect($this->transferTypeCatalog($currency));
        $resolved = $catalog->first(function (array $item) use ($normalized): bool {
            return $normalized !== ''
                && (
                    strtolower((string) ($item['code'] ?? '')) === $normalized
                    || strtolower((string) ($item['label'] ?? '')) === $normalized
                );
        });

        return $resolved ?? ($catalog->first() ?? [
            'code' => 'standard',
            'label' => 'Standard',
            'description' => 'Regular transfer',
            'settlement_eta' => 'Same day',
            'base_fee' => 0,
            'percent_fee' => 0,
            'min_amount' => 0.01,
            'max_amount' => 100000,
            'currency' => strtoupper($currency),
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function upsertBeneficiary(User $user, array $payload): BankBeneficiary
    {
        $accountNumber = trim((string) ($payload['account_number'] ?? ''));
        $accountNumberHash = $this->pii->identifierHash($accountNumber);

        $beneficiary = BankBeneficiary::query()->firstOrNew([
            'user_id' => $user->id,
            'bank_name' => (string) ($payload['bank_name'] ?? ''),
            'account_number_hash' => $accountNumberHash,
        ]);

        $beneficiary->fill(array_merge([
            'beneficiary_name' => (string) ($payload['beneficiary_name'] ?? $payload['account_name'] ?? 'Beneficiary'),
            'bank_name' => (string) ($payload['bank_name'] ?? ''),
            'account_number' => $accountNumber,
            'bank_code' => (string) ($payload['bank_code'] ?? '') ?: null,
            'swift_code' => (string) ($payload['swift_code'] ?? '') ?: null,
            'country_code' => strtoupper((string) ($payload['country_code'] ?? '')) ?: null,
            'is_active' => true,
            'meta' => array_filter([
                'account_name' => (string) ($payload['account_name'] ?? ''),
                'routing_number' => (string) ($payload['routing_number'] ?? ''),
                'nickname' => (string) ($payload['nickname'] ?? ''),
                'currency' => strtoupper((string) ($payload['currency'] ?? '')),
            ], fn (mixed $value): bool => $value !== ''),
        ], $this->pii->identifier('account_number', $accountNumber)));
        $beneficiary->save();

        return $beneficiary->fresh();
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBeneficiary(BankBeneficiary $beneficiary): array
    {
        $meta = is_array($beneficiary->meta) ? $beneficiary->meta : [];
        $accountName = trim((string) ($meta['account_name'] ?? $beneficiary->beneficiary_name));
        $nickname = trim((string) ($meta['nickname'] ?? ''));
        $routingNumber = trim((string) ($meta['routing_number'] ?? ''));
        $currency = strtoupper(trim((string) ($meta['currency'] ?? '')));

        return [
            'id' => $beneficiary->id,
            'beneficiary_name' => $beneficiary->beneficiary_name,
            'nickname' => $nickname !== '' ? $nickname : null,
            'title' => $nickname !== '' ? $nickname : $beneficiary->beneficiary_name,
            'account_name' => $accountName,
            'bank_name' => $beneficiary->bank_name,
            'account_number' => $beneficiary->account_number,
            'masked_account_number' => $this->maskAccountNumber((string) $beneficiary->account_number),
            'bank_code' => $beneficiary->bank_code,
            'swift_code' => $beneficiary->swift_code,
            'routing_number' => $routingNumber !== '' ? $routingNumber : null,
            'country_code' => $beneficiary->country_code,
            'currency' => $currency !== '' ? $currency : null,
            'subtitle' => trim($beneficiary->bank_name.' | '.$this->maskAccountNumber((string) $beneficiary->account_number)),
            'is_active' => (bool) $beneficiary->is_active,
        ];
    }

    private function maskAccountNumber(string $accountNumber): string
    {
        $digits = preg_replace('/\s+/', '', trim($accountNumber));
        if ($digits === '') {
            return '';
        }

        return '**** '.substr($digits, -4);
    }
}
