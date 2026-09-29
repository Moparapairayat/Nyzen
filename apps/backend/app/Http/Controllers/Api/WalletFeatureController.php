<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\RecipientFavorite;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Ledger\LedgerService;
use App\Services\Ledger\Leg;
use App\Services\TransactionContextService;
use App\Services\TransactionReportingService;
use App\Services\TransactionTaxonomyService;
use App\Services\TransferRiskService;
use App\Services\WalletFlowService;
use App\Support\DevMoney;
use App\Support\Money\Money;
use App\Support\PublicAsset;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WalletFeatureController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly TransferRiskService $transferRisk,
        private readonly TransactionTaxonomyService $taxonomy,
        private readonly TransactionContextService $transactionContext,
        private readonly TransactionReportingService $transactionReporting,
    ) {}

    public function transactions(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'type' => ['nullable', 'string', 'max:80'],
            'category' => ['nullable', 'string', 'in:all,wallet,payments,banking,growth'],
            'direction' => ['nullable', 'string', 'in:all,credit,debit'],
            'status' => ['nullable', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
            'display_currency' => ['nullable', 'string', 'size:3'],
            'order' => ['nullable', 'string', 'in:latest,oldest'],
            'search' => ['nullable', 'string', 'max:160'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $user = $request->user();
        $displayCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['display_currency']) ? (string) $validated['display_currency'] : null,
        );

        $baseQuery = $user->transactions();
        $this->applyTransactionHistoryFilters($baseQuery, $validated);

        $summaryRows = (clone $baseQuery)->get();
        $rowsQuery = clone $baseQuery;
        if (($validated['order'] ?? 'latest') === 'oldest') {
            $rowsQuery->orderBy('id');
        } else {
            $rowsQuery->latest('id');
        }

        $rows = $rowsQuery->paginate($limit);
        $mergedMetaMap = $this->transactionContext->mergedMetaMap($rows->items());

        return response()->json([
            'transactions' => collect($rows->items())
                ->map(fn (Transaction $tx) => $this->serializeTransaction($tx, $mergedMetaMap[$tx->id] ?? null))
                ->values(),
            'summary' => $this->buildTransactionHistorySummary($summaryRows, $displayCurrency),
            'operational_breakdown' => $this->transactionReporting->operationalBreakdownForUser($user->id),
            'filters' => $this->buildTransactionHistoryFilterMeta($user),
            'applied' => [
                'category' => $validated['category'] ?? 'all',
                'direction' => $validated['direction'] ?? 'all',
                'status' => $validated['status'] ?? 'all',
                'order' => $validated['order'] ?? 'latest',
                'type' => $validated['type'] ?? null,
                'currency' => isset($validated['currency']) ? strtoupper((string) $validated['currency']) : null,
                'display_currency' => $displayCurrency,
                'search' => isset($validated['search']) ? trim((string) $validated['search']) : null,
            ],
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function transactionDetails(Request $request, string $reference): JsonResponse
    {
        $tx = $this->findUserTransaction($request, $reference);
        $meta = $this->transactionContext->mergedMeta($tx);
        $counterparty = is_array($meta['counterparty'] ?? null) ? $meta['counterparty'] : [];
        $balanceSnapshot = $this->resolveBalanceSnapshot($tx, $meta);
        $statusLifecycle = $this->buildStatusLifecycle($tx, $meta);
        $providerReference = $this->resolveProviderReference($meta);
        $authMethod = trim((string) ($meta['auth_method'] ?? ($meta['risk']['auth_method'] ?? '')));
        $recipientVerificationState = trim((string) (
            $meta['recipient_verification_state']
            ?? $counterparty['verification_state']
            ?? ((bool) ($counterparty['is_verified'] ?? false) ? 'verified' : 'basic')
        ));
        $nextActions = $this->buildTransactionNextActions($tx, $statusLifecycle, $meta);

        return response()->json([
            'transaction' => [
                'reference' => $tx->tx_ref,
                'direction' => $tx->direction,
                'amount' => (float) $tx->amount,
                'fee' => (float) $tx->fee,
                'gross_amount' => (float) $tx->amount,
                'net_amount' => (float) $tx->net_amount,
                'currency' => (string) $tx->currency,
                'type' => $tx->type,
                'status' => $tx->status,
                'created_at' => optional($tx->created_at)?->toIso8601String(),
                'note' => $meta['note'] ?? $tx->description,
                'pre_balance' => $balanceSnapshot['pre_balance'],
                'post_balance' => $balanceSnapshot['post_balance'],
                'balance_currency' => $balanceSnapshot['currency'],
                'provider_reference' => $providerReference,
                'auth_method' => $authMethod !== '' ? $authMethod : null,
                'recipient_verification_state' => $recipientVerificationState !== '' ? $recipientVerificationState : null,
                'status_lifecycle' => $statusLifecycle,
                'metadata' => $meta,
            ],
            'source' => [
                'module' => $tx->type,
                'id' => $tx->id,
                'status' => $tx->status,
                'note' => $meta['note'] ?? $tx->description,
                'extra' => $meta,
            ],
            'counterparty' => $counterparty,
            'status_lifecycle' => $statusLifecycle,
            'next_actions' => $nextActions,
        ]);
    }

    public function transactionStatus(Request $request, string $reference): JsonResponse
    {
        $tx = $this->findUserTransaction($request, $reference);
        $meta = $this->transactionContext->mergedMeta($tx);
        $statusLifecycle = $this->buildStatusLifecycle($tx, $meta);
        $balanceSnapshot = $this->resolveBalanceSnapshot($tx, $meta);

        return response()->json([
            'transaction' => [
                'reference' => $tx->tx_ref,
                'status' => $tx->status,
                'type' => $tx->type,
                'direction' => $tx->direction,
                'amount' => (float) $tx->amount,
                'currency' => (string) $tx->currency,
                'provider_reference' => $this->resolveProviderReference($meta),
                'pre_balance' => $balanceSnapshot['pre_balance'],
                'post_balance' => $balanceSnapshot['post_balance'],
                'balance_currency' => $balanceSnapshot['currency'],
                'updated_at' => optional($tx->updated_at)?->toIso8601String(),
            ],
            'status_lifecycle' => $statusLifecycle,
            'next_actions' => $this->buildTransactionNextActions($tx, $statusLifecycle, $meta),
        ]);
    }

    public function transactionReceipt(Request $request, string $reference): JsonResponse
    {
        $tx = $this->findUserTransaction($request, $reference);
        $meta = $this->transactionContext->mergedMeta($tx);
        $verificationHash = hash('sha256', $tx->tx_ref.'|'.$tx->user_id);
        $generatedAt = now()->toIso8601String();
        $statusLifecycle = $this->buildStatusLifecycle($tx, $meta);
        $balanceSnapshot = $this->resolveBalanceSnapshot($tx, $meta);

        return response()->json([
            'receipt' => [
                'verification_hash' => $verificationHash,
                'generated_at' => $generatedAt,
                'url' => sprintf('nyzen://receipt/%s', $tx->tx_ref),
                'transaction' => [
                    'reference' => $tx->tx_ref,
                    'status' => $tx->status,
                    'type' => $tx->type,
                    'amount' => (float) $tx->amount,
                    'currency' => (string) $tx->currency,
                    'created_at' => optional($tx->created_at)?->toIso8601String(),
                    'provider_reference' => $this->resolveProviderReference($meta),
                    'pre_balance' => $balanceSnapshot['pre_balance'],
                    'post_balance' => $balanceSnapshot['post_balance'],
                    'balance_currency' => $balanceSnapshot['currency'],
                    'status_lifecycle' => $statusLifecycle,
                ],
                'next_actions' => $this->buildTransactionNextActions($tx, $statusLifecycle, $meta),
                'image' => $this->buildReceiptImagePayload($tx, $verificationHash, $generatedAt),
            ],
        ]);
    }

    public function recipientResolve(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'identifier' => ['required', 'string', 'max:190'],
        ]);

        $user = $request->user();
        $recipient = $this->resolveRecipient((string) $validated['identifier']);
        if (! $recipient) {
            throw ValidationException::withMessages([
                'identifier' => ['Recipient not found.'],
            ]);
        }

        return response()->json([
            'recipient' => $this->serializeRecipient($recipient, $user),
            'fee' => 0,
        ]);
    }

    public function transferPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'recipient' => ['required', 'string', 'max:190'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $user = $request->user();
        $recipient = $this->resolveRecipient((string) $validated['recipient']);
        if (! $recipient) {
            throw ValidationException::withMessages([
                'recipient' => ['Recipient not found.'],
            ]);
        }
        if ($recipient->id === $user->id) {
            throw ValidationException::withMessages([
                'recipient' => ['You cannot transfer money to yourself.'],
            ]);
        }

        $amount = round((float) $validated['amount'], 2);
        $transferCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $transferCurrency);
        $fee = 0.0;
        $totalDebit = round($amount + $fee, 2);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $transferCurrency), 2);

        if ($totalDebit > $availableBalance) {
            throw ValidationException::withMessages([
                'amount' => ['Insufficient balance.'],
            ]);
        }

        $risk = $this->transferRisk->evaluate($user, $recipient, $amount, $transferCurrency);
        $recipientCurrency = $this->walletFlow->resolveCurrency($recipient);
        $receiverGets = round($this->walletFlow->convertAmount($amount, $transferCurrency, $recipientCurrency), 2);
        $fxRateToRecipient = round($this->walletFlow->convertAmount(1, $transferCurrency, $recipientCurrency), 8);

        return response()->json([
            'recipient' => $this->serializeRecipient($recipient, $user),
            'quote' => [
                'currency' => strtoupper($transferCurrency),
                'amount' => $amount,
                'fee' => $fee,
                'total_debit' => $totalDebit,
                'available_balance' => $availableBalance,
                'can_send' => ! $risk['blocked'],
                'reason_code' => $risk['reason_code'],
                'receiver_gets' => $receiverGets,
                'receiver_currency' => $recipientCurrency,
                'fx_rate_to_receiver' => $fxRateToRecipient,
                'fx_rate_label' => sprintf(
                    '1 %s = %s %s',
                    strtoupper($transferCurrency),
                    number_format($fxRateToRecipient, 6, '.', ''),
                    strtoupper($recipientCurrency),
                ),
            ],
            'safety' => $risk,
        ]);
    }

    public function transferHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = $request->user()->transactions()
            ->where('type', 'transfer')
            ->where('direction', 'debit')
            ->latest('id');

        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['currency'])) {
            $query->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }

        $rows = $query->paginate($limit);

        return response()->json([
            'send_moneys' => collect($rows->items())
                ->map(fn (Transaction $tx) => $this->serializeSendMoneyHistory($tx))
                ->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function recipientRecent(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $transactions = $request->user()->transactions()
            ->where('type', 'transfer')
            ->latest('id')
            ->limit(200)
            ->get();

        $rawItems = collect($transactions)
            ->map(function (Transaction $tx): ?array {
                $meta = is_array($tx->meta) ? $tx->meta : [];
                $counterparty = is_array($meta['counterparty'] ?? null) ? $meta['counterparty'] : null;
                if (! $counterparty) {
                    return null;
                }

                return [
                    'id' => isset($counterparty['id']) ? (int) $counterparty['id'] : null,
                    'username' => $counterparty['username'] ?? null,
                    'mobile' => $counterparty['mobile'] ?? null,
                    'display_name' => $counterparty['name'] ?? null,
                ];
            })
            ->filter()
            ->unique(fn (array $row) => strtolower((string) ($row['username'] ?? $row['mobile'] ?? '')))
            ->values()
            ->take($limit)
            ->all();

        $recipientIds = collect($rawItems)
            ->pluck('id')
            ->filter(fn ($id) => is_int($id) && $id > 0)
            ->values()
            ->all();
        $recipientUsers = User::query()
            ->whereIn('id', $recipientIds)
            ->get()
            ->keyBy('id');

        $items = collect($rawItems)
            ->map(function (array $row) use ($request, $recipientUsers): array {
                $recipientId = (int) ($row['id'] ?? 0);
                /** @var User|null $recipient */
                $recipient = $recipientId > 0 ? $recipientUsers->get($recipientId) : null;
                if ($recipient instanceof User) {
                    return $this->serializeRecipient($recipient, $request->user());
                }

                return [
                    'id' => $recipientId > 0 ? 'recipient-'.$recipientId : null,
                    'username' => $row['username'] ?? null,
                    'mobile' => $row['mobile'] ?? null,
                    'display_name' => $row['display_name'] ?? ($row['username'] ?? $row['mobile'] ?? 'Recipient'),
                    'avatar_url' => null,
                    'country_code' => null,
                    'dial_code' => null,
                    'identifiers' => [
                        'username' => ! empty($row['username']) ? '@'.ltrim((string) $row['username'], '@') : null,
                        'mobile' => $row['mobile'] ?? null,
                    ],
                    'type' => 'USER',
                    'is_favorite' => false,
                    'is_verified' => false,
                    'verification_state' => 'basic',
                ];
            })
            ->values()
            ->all();

        return response()->json([
            'recipients' => $items,
        ]);
    }

    public function recipientFavorites(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
        ]);
        $limit = (int) ($validated['limit'] ?? 100);

        $favorites = RecipientFavorite::query()
            ->where('user_id', $request->user()->id)
            ->with('recipient')
            ->latest('id')
            ->limit($limit)
            ->get();

        $items = $favorites
            ->filter(fn (RecipientFavorite $favorite): bool => $favorite->recipient instanceof User)
            ->map(function (RecipientFavorite $favorite) use ($request): array {
                /** @var User $recipient */
                $recipient = $favorite->recipient;
                $payload = $this->serializeRecipient($recipient, $request->user(), true);
                $payload['favorite_alias'] = $favorite->alias;
                $payload['is_trusted'] = (bool) $favorite->is_trusted;

                return $payload;
            })
            ->values()
            ->all();

        return response()->json([
            'recipients' => $items,
        ]);
    }

    public function recipientFavorite(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'recipient' => ['required', 'string', 'max:190'],
            'favorite' => ['required', 'boolean'],
            'alias' => ['nullable', 'string', 'max:80'],
            'is_trusted' => ['nullable', 'boolean'],
        ]);

        $user = $request->user();
        $recipient = $this->resolveRecipient((string) $validated['recipient']);
        if (! $recipient) {
            throw ValidationException::withMessages([
                'recipient' => ['Recipient not found.'],
            ]);
        }
        if ($recipient->id === $user->id) {
            throw ValidationException::withMessages([
                'recipient' => ['You cannot favorite yourself.'],
            ]);
        }

        $favorite = (bool) $validated['favorite'];
        if ($favorite) {
            RecipientFavorite::query()->updateOrCreate(
                [
                    'user_id' => $user->id,
                    'recipient_user_id' => $recipient->id,
                ],
                [
                    'alias' => isset($validated['alias']) ? trim((string) $validated['alias']) : null,
                    'is_trusted' => (bool) ($validated['is_trusted'] ?? false),
                ],
            );
        } else {
            RecipientFavorite::query()
                ->where('user_id', $user->id)
                ->where('recipient_user_id', $recipient->id)
                ->delete();
        }

        return response()->json([
            'recipient' => $this->serializeRecipient($recipient, $user, $favorite),
            'favorite' => $favorite,
        ]);
    }

    public function transfer(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'recipient' => ['required', 'string', 'max:190'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'size:3'],
            'safety_confirmed' => ['nullable', 'boolean'],
        ]);

        $user = $request->user();
        $recipient = $this->resolveRecipient((string) $validated['recipient']);
        if (! $recipient) {
            throw ValidationException::withMessages([
                'recipient' => ['Recipient not found.'],
            ]);
        }
        if ($recipient->id === $user->id) {
            throw ValidationException::withMessages([
                'recipient' => ['You cannot transfer money to yourself.'],
            ]);
        }
        // A fingerprint on the phone unlocks the stored PIN, which arrives here like a typed one.
        TransactionPin::verify($user, (string) $validated['pin']);
        $authMethod = 'pin';

        $amount = round((float) $validated['amount'], 2);
        $transferCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $transferCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $transferCurrency), 2);
        if ($amount > $availableBalance) {
            return $this->transferRiskRejection(
                reasonCode: 'INSUFFICIENT_BALANCE',
                message: 'Insufficient balance.',
                extra: [
                    'available_balance' => $availableBalance,
                    'requested_amount' => $amount,
                    'currency' => strtoupper($transferCurrency),
                ],
            );
        }

        $risk = $this->transferRisk->evaluate($user, $recipient, $amount, $transferCurrency);
        if ($risk['blocked']) {
            return $this->transferRiskRejection(
                reasonCode: (string) ($risk['reason_code'] ?? 'TRANSFER_BLOCKED'),
                message: (string) ($risk['message'] ?? 'This transfer cannot be processed right now.'),
                extra: [
                    'safety' => $risk,
                ],
            );
        }

        $requiresSafetyConfirmation = (bool) ($risk['requires_confirmation'] ?? false);
        $safetyConfirmed = (bool) ($validated['safety_confirmed'] ?? false);
        if ($requiresSafetyConfirmation && ! $safetyConfirmed) {
            return $this->transferRiskRejection(
                reasonCode: 'TRANSFER_SAFETY_CONFIRMATION_REQUIRED',
                message: 'Confirm recipient details before sending this transfer.',
                extra: [
                    'safety' => $risk,
                ],
            );
        }
        $recipientCurrency = $this->walletFlow->resolveCurrency($recipient);
        $recipientReceivesAmount = round(
            $this->walletFlow->convertAmount($amount, $transferCurrency, $recipientCurrency),
            2,
        );
        $fxRateToRecipient = round($this->walletFlow->convertAmount(1, $transferCurrency, $recipientCurrency), 8);
        $senderBalanceBefore = $availableBalance;
        $senderBalanceAfter = round(max($senderBalanceBefore - $amount, 0), 2);
        $recipientWallet = $this->walletFlow->walletFor($recipient, $recipientCurrency);
        $recipientBalanceBefore = round($this->walletFlow->displayBalance($recipientWallet, $recipientCurrency), 2);
        $recipientBalanceAfter = round($recipientBalanceBefore + $recipientReceivesAmount, 2);
        $recipientIsVerified = $this->isRecipientVerified($recipient);
        $settledAt = now()->toIso8601String();

        $riskMeta = [
            'blocked' => false,
            'reason_code' => $risk['reason_code'] ?? null,
            'requires_confirmation' => $requiresSafetyConfirmation,
            'safety_confirmed' => $safetyConfirmed,
            'auth_method' => $authMethod,
            'recipient_is_new' => (bool) ($risk['recipient_is_new'] ?? false),
            'flags' => $risk['flags'] ?? [],
            'metrics' => $risk['metrics'] ?? [],
            'receiver_gets' => $recipientReceivesAmount,
            'receiver_currency' => $recipientCurrency,
            'fx_rate_to_receiver' => $fxRateToRecipient,
        ];

        // Both sides or neither: a failed credit must not leave the sender charged.
        $senderTx = DB::transaction(function () use ($user, $wallet, $amount, $validated, $recipient, $recipientIsVerified, $riskMeta, $authMethod, $senderBalanceBefore, $senderBalanceAfter, $transferCurrency, $settledAt, $recipientWallet, $recipientReceivesAmount, $recipientBalanceBefore, $recipientBalanceAfter, $recipientCurrency, $fxRateToRecipient) {
            $senderTx = $this->walletFlow->record(
                $user,
                $wallet,
                'transfer',
                'debit',
                $amount,
                0,
                -$amount,
                $validated['note'] ?? 'Wallet transfer',
                [
                    'note' => $validated['note'] ?? null,
                    'counterparty' => [
                        'id' => $recipient->id,
                        'name' => $recipient->name,
                        'username' => $recipient->username,
                        'mobile' => $recipient->phone,
                        'type' => 'USER',
                        'is_verified' => $recipientIsVerified,
                        'verification_state' => $recipientIsVerified ? 'verified' : 'basic',
                    ],
                    'risk' => $riskMeta,
                    'auth_method' => $authMethod,
                    'recipient_verification_state' => $recipientIsVerified ? 'verified' : 'basic',
                    'wallet_balance_before' => $senderBalanceBefore,
                    'wallet_balance_after' => $senderBalanceAfter,
                    'wallet_balance_currency' => strtoupper($transferCurrency),
                    'processing_at' => $settledAt,
                    'settled_at' => $settledAt,
                ],
            );

            $this->walletFlow->record(
                $recipient,
                $recipientWallet,
                'transfer_receive',
                'credit',
                $recipientReceivesAmount,
                0,
                $recipientReceivesAmount,
                'Received money',
                [
                    'counterparty' => [
                        'id' => $user->id,
                        'name' => $user->name,
                        'username' => $user->username,
                        'mobile' => $user->phone,
                        'type' => 'USER',
                    ],
                    'risk' => $riskMeta,
                    'auth_method' => $authMethod,
                    'wallet_balance_before' => $recipientBalanceBefore,
                    'wallet_balance_after' => $recipientBalanceAfter,
                    'wallet_balance_currency' => strtoupper($recipientCurrency),
                    'processing_at' => $settledAt,
                    'settled_at' => $settledAt,
                ],
            );

            // Sent in one currency, received in another: NyZen's FX position takes the one and
            // gives the other, so each currency's transit account still nets to zero.
            if (strtoupper($transferCurrency) !== strtoupper($recipientCurrency)) {
                $sent = Money::of(number_format($amount, 2, '.', ''), $transferCurrency);
                $received = Money::of(number_format($recipientReceivesAmount, 2, '.', ''), $recipientCurrency);
                $ledger = app(LedgerService::class);
                $ledger->post(
                    'p2p_fx',
                    [
                        Leg::debit($ledger->system(LedgerService::PURPOSE_P2P_TRANSIT, $sent->currency()), $sent),
                        Leg::credit($ledger->system(LedgerService::PURPOSE_FX_POSITION, $sent->currency()), $sent),
                        Leg::debit($ledger->system(LedgerService::PURPOSE_FX_POSITION, $received->currency()), $received),
                        Leg::credit($ledger->system(LedgerService::PURPOSE_P2P_TRANSIT, $received->currency()), $received),
                    ],
                    $user,
                    'p2p-fx:'.$senderTx->tx_ref,
                    "Transfer converted from {$sent->currency()} to {$received->currency()}",
                    ['transaction' => $senderTx->tx_ref, 'rate' => $fxRateToRecipient],
                );
            }

            return $senderTx;
        });

        $freshWallet = $wallet->fresh();
        $newBalance = (float) ($freshWallet?->balance ?? 0);
        $idempotencyKey = trim((string) $request->header('Idempotency-Key'));
        $senderMeta = is_array($senderTx->meta) ? $senderTx->meta : [];
        $statusLifecycle = $this->buildStatusLifecycle($senderTx, $senderMeta);
        $nextActions = $this->buildTransactionNextActions($senderTx, $statusLifecycle, $senderMeta);

        return response()->json([
            'transaction' => $this->serializeTransaction($senderTx),
            'wallet' => [
                'new_balance' => $newBalance,
            ],
            'new_balance' => $newBalance,
            'decision' => [
                'status' => 'approved',
                'reason_code' => 'TRANSFER_APPROVED',
                'safety_confirmed' => $safetyConfirmed,
                'recipient_is_new' => (bool) ($risk['recipient_is_new'] ?? false),
                'auth_method' => $authMethod,
                'status_lifecycle' => $statusLifecycle,
            ],
            'analytics' => [
                'flow' => 'p2p_send_money',
                'risk_flags' => collect(is_array($risk['flags'] ?? null) ? $risk['flags'] : [])
                    ->filter(static fn (mixed $value): bool => (bool) $value)
                    ->keys()
                    ->values()
                    ->all(),
                'idempotency_key' => $idempotencyKey !== '' ? $idempotencyKey : null,
                'processed_at' => now()->toIso8601String(),
            ],
            'quote' => [
                'currency' => strtoupper($transferCurrency),
                'amount' => $amount,
                'fee' => 0.0,
                'total_debit' => $amount,
                'receiver_gets' => $recipientReceivesAmount,
                'receiver_currency' => $recipientCurrency,
                'fx_rate_to_receiver' => $fxRateToRecipient,
                'fx_rate_label' => sprintf(
                    '1 %s = %s %s',
                    strtoupper($transferCurrency),
                    number_format($fxRateToRecipient, 6, '.', ''),
                    strtoupper($recipientCurrency),
                ),
            ],
            'status_lifecycle' => $statusLifecycle,
            'next_actions' => $nextActions,
        ]);
    }

    public function devFund(Request $request): JsonResponse
    {
        // Free money for trying the app locally; on any real server the route does not exist.
        abort_unless(DevMoney::allowed(), 404);

        $validated = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $user = $request->user();
        $wallet = $this->walletFlow->walletFor(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $amount = round((float) $validated['amount'], 2);

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'add_money',
            'credit',
            $amount,
            0,
            $amount,
            $validated['note'] ?? 'Developer fund',
            [
                'note' => $validated['note'] ?? null,
                'counterparty' => [
                    'type' => 'SYSTEM',
                    'name' => 'NyZen',
                ],
            ],
        );

        return response()->json([
            'transaction' => $this->serializeTransaction($tx),
            'wallet' => [
                'new_balance' => (float) $wallet->fresh()->balance,
            ],
            'new_balance' => (float) $wallet->fresh()->balance,
        ]);
    }

    private function findUserTransaction(Request $request, string $reference): Transaction
    {
        return $request->user()->transactions()
            ->where('tx_ref', urldecode($reference))
            ->firstOrFail();
    }

    /**
     * @return array<string, string>
     */
    private function buildReceiptImagePayload(Transaction $tx, string $verificationHash, string $generatedAt): array
    {
        $currency = strtoupper((string) $tx->currency);
        $safeReference = strtolower((string) preg_replace('/[^a-zA-Z0-9_-]+/', '-', (string) $tx->tx_ref));
        $safeReference = trim($safeReference, '-');
        if ($safeReference === '') {
            $safeReference = 'transaction';
        }

        $rows = [
            ['Reference', (string) $tx->tx_ref],
            ['Type', strtoupper((string) $tx->type)],
            ['Direction', strtoupper((string) $tx->direction)],
            ['Status', strtoupper((string) $tx->status)],
            ['Amount', sprintf('%s %.2f', $currency, (float) $tx->amount)],
            ['Fee', sprintf('%s %.2f', $currency, (float) $tx->fee)],
            ['Net', sprintf('%s %.2f', $currency, (float) $tx->net_amount)],
            ['Created', (string) optional($tx->created_at)?->toIso8601String()],
            ['Verification', $verificationHash],
        ];

        $svg = $this->buildReceiptSvg($rows, $generatedAt);
        $base64 = base64_encode($svg);

        return [
            'mime_type' => 'image/svg+xml',
            'extension' => 'svg',
            'file_name' => sprintf('nyzen-receipt-%s.svg', $safeReference),
            'base64' => $base64,
            'data_uri' => 'data:image/svg+xml;base64,'.$base64,
        ];
    }

    /**
     * @param  array<int, array{0: string, 1: string}>  $rows
     */
    private function buildReceiptSvg(array $rows, string $generatedAt): string
    {
        $escape = static fn (string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_XML1, 'UTF-8');

        $width = 1080;
        $headerHeight = 260;
        $rowHeight = 72;
        $footerHeight = 120;
        $height = $headerHeight + (count($rows) * $rowHeight) + $footerHeight;

        $rowsMarkup = '';
        foreach ($rows as $index => $row) {
            $y = $headerHeight + 50 + ($index * $rowHeight);
            $lineY = $y + 28;
            $rowsMarkup .= sprintf(
                '<text x="80" y="%1$d" font-family="Arial, sans-serif" font-size="24" fill="#64748B">%2$s</text>'
                .'<text x="1000" y="%1$d" text-anchor="end" font-family="Arial, sans-serif" font-size="24" font-weight="700" fill="#0F172A">%3$s</text>'
                .'<line x1="80" y1="%4$d" x2="1000" y2="%4$d" stroke="#E2E8F0" stroke-width="2" />',
                $y,
                $escape((string) ($row[0] ?? '')),
                $escape((string) ($row[1] ?? '')),
                $lineY,
            );
        }

        return sprintf(
            '<svg xmlns="http://www.w3.org/2000/svg" width="%1$d" height="%2$d" viewBox="0 0 %1$d %2$d">'
            .'<defs><linearGradient id="receipt-bg" x1="0" y1="0" x2="1" y2="1">'
            .'<stop offset="0%%" stop-color="#0F172A" /><stop offset="100%%" stop-color="#1D4ED8" />'
            .'</linearGradient></defs>'
            .'<rect x="0" y="0" width="%1$d" height="%2$d" fill="#F8FAFC" />'
            .'<rect x="48" y="48" width="984" height="%3$d" rx="34" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2" />'
            .'<rect x="48" y="48" width="984" height="220" rx="34" fill="url(#receipt-bg)" />'
            .'<text x="80" y="130" font-family="Arial, sans-serif" font-size="48" font-weight="700" fill="#FFFFFF">NyZen Receipt</text>'
            .'<text x="80" y="184" font-family="Arial, sans-serif" font-size="24" fill="#CBD5E1">Generated: %4$s</text>'
            .'<text x="1000" y="184" text-anchor="end" font-family="Arial, sans-serif" font-size="22" fill="#E2E8F0">Secure Transaction Record</text>'
            .'%5$s'
            .'<text x="80" y="%6$d" font-family="Arial, sans-serif" font-size="20" fill="#94A3B8">Generated by NyZen backend</text>'
            .'</svg>',
            $width,
            $height,
            $height - 96,
            $escape($generatedAt),
            $rowsMarkup,
            $height - 42,
        );
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array{pre_balance: ?float, post_balance: ?float, currency: string}
     */
    private function resolveBalanceSnapshot(Transaction $tx, array $meta): array
    {
        $currency = strtoupper((string) ($meta['wallet_balance_currency'] ?? $tx->currency));
        $preBalance = $this->parseNullableAmount($meta['wallet_balance_before'] ?? ($meta['pre_balance'] ?? null));
        $postBalance = $this->parseNullableAmount($meta['wallet_balance_after'] ?? ($meta['post_balance'] ?? null));
        $amount = round((float) $tx->amount, 2);
        $isDebit = strtolower((string) $tx->direction) === 'debit';

        if ($postBalance === null && $preBalance !== null) {
            $postBalance = round($isDebit ? $preBalance - $amount : $preBalance + $amount, 2);
        } elseif ($preBalance === null && $postBalance !== null) {
            $preBalance = round($isDebit ? $postBalance + $amount : $postBalance - $amount, 2);
        }

        return [
            'pre_balance' => $preBalance,
            'post_balance' => $postBalance,
            'currency' => $currency,
        ];
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array<string, mixed>
     */
    private function buildStatusLifecycle(Transaction $tx, array $meta): array
    {
        $status = strtolower(trim((string) $tx->status));
        $isFailed = str_contains($status, 'fail')
            || str_contains($status, 'reject')
            || str_contains($status, 'cancel')
            || str_contains($status, 'error');
        $isPending = str_contains($status, 'pending')
            || str_contains($status, 'initiated')
            || str_contains($status, 'process');

        $current = $isFailed ? 'failed' : ($isPending ? 'processing' : 'completed');
        $createdAt = optional($tx->created_at)?->toIso8601String();
        $updatedAt = optional($tx->updated_at)?->toIso8601String();
        $processingAt = is_scalar($meta['processing_at'] ?? null)
            ? trim((string) $meta['processing_at'])
            : null;
        $settledAt = is_scalar($meta['settled_at'] ?? null)
            ? trim((string) $meta['settled_at'])
            : null;

        if (! $processingAt && $current !== 'completed') {
            $processingAt = $updatedAt;
        }
        if (! $settledAt && $current === 'completed') {
            $settledAt = $updatedAt;
        }

        $steps = [
            [
                'key' => 'initiated',
                'label' => 'Initiated',
                'state' => 'done',
                'timestamp' => $createdAt,
            ],
            [
                'key' => 'processing',
                'label' => 'Processing',
                'state' => $current === 'processing' ? 'active' : ($current === 'completed' ? 'done' : 'todo'),
                'timestamp' => $current === 'completed' ? $processingAt : ($current === 'processing' ? $processingAt : null),
            ],
            [
                'key' => 'completed',
                'label' => 'Completed',
                'state' => $current === 'completed' ? 'done' : 'todo',
                'timestamp' => $current === 'completed' ? $updatedAt : null,
            ],
            [
                'key' => 'settled',
                'label' => 'Settled',
                'state' => $current === 'completed' ? 'done' : 'todo',
                'timestamp' => $current === 'completed' ? $settledAt : null,
            ],
        ];

        if ($current === 'failed') {
            $steps[] = [
                'key' => 'failed',
                'label' => 'Failed',
                'state' => 'active',
                'timestamp' => $updatedAt,
            ];
        }

        return [
            'status' => (string) $tx->status,
            'current' => $current,
            'steps' => $steps,
        ];
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function resolveProviderReference(array $meta): ?string
    {
        $bkash = is_array($meta['bkash'] ?? null) ? $meta['bkash'] : [];
        $candidates = [
            $meta['provider_reference'] ?? null,
            $meta['trx_id'] ?? null,
            $meta['payment_id'] ?? null,
            $bkash['trx_id'] ?? null,
            $bkash['payment_id'] ?? null,
        ];

        foreach ($candidates as $candidate) {
            if (! is_scalar($candidate)) {
                continue;
            }
            $value = trim((string) $candidate);
            if ($value !== '') {
                return $value;
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $statusLifecycle
     * @param  array<string, mixed>  $meta
     * @return list<array{key:string,label:string,screen:string}>
     */
    private function buildTransactionNextActions(Transaction $tx, array $statusLifecycle, array $meta): array
    {
        $current = strtolower((string) ($statusLifecycle['current'] ?? 'completed'));

        if ($current === 'failed') {
            return [
                ['key' => 'retry', 'label' => 'Retry transfer', 'screen' => 'SendMoneyScreen'],
                ['key' => 'support', 'label' => 'Contact support', 'screen' => 'SupportTicketListScreen'],
            ];
        }

        if ($current === 'processing') {
            return [
                ['key' => 'refresh', 'label' => 'Refresh status', 'screen' => 'TransactionDetailsScreen'],
                ['key' => 'history', 'label' => 'View history', 'screen' => 'SendMoneyHistoryScreen'],
            ];
        }

        $actions = [
            ['key' => 'share_receipt', 'label' => 'Share receipt', 'screen' => 'TransactionDetailsScreen'],
            ['key' => 'history', 'label' => 'View history', 'screen' => 'SendMoneyHistoryScreen'],
            ['key' => 'send_again', 'label' => 'Send again', 'screen' => 'SendMoneyScreen'],
        ];

        if (strtolower((string) $tx->type) === 'transfer') {
            $counterparty = is_array($meta['counterparty'] ?? null) ? $meta['counterparty'] : [];
            $hasRecipient = trim((string) ($counterparty['username'] ?? $counterparty['mobile'] ?? '')) !== '';
            if ($hasRecipient) {
                $actions[] = ['key' => 'save_favorite', 'label' => 'Save recipient', 'screen' => 'SendMoneySuccessScreen'];
            }
        }

        return $actions;
    }

    private function parseNullableAmount(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (! is_numeric($value)) {
            return null;
        }

        return round((float) $value, 2);
    }

    private function resolveRecipient(string $identifier): ?User
    {
        $value = trim($identifier);
        if ($value === '') {
            return null;
        }

        $email = strtolower($value);
        $username = strtolower(ltrim($value, '@'));
        $plainPhone = ltrim($value, '+');
        $walletId = strtoupper($value);

        return User::query()
            ->where(function ($builder) use ($email, $username, $value, $plainPhone, $walletId): void {
                $builder->where('wallet_id', $walletId)
                    ->orWhere('email', $email)
                    ->orWhereRaw('LOWER(username) = ?', [$username])
                    ->orWhere('phone', $value)
                    ->orWhereRaw("REPLACE(phone, '+', '') = ?", [$plainPhone]);
            })
            ->first();
    }

    /**
     * @param  array<string, mixed>  $extra
     */
    private function transferRiskRejection(string $reasonCode, string $message, array $extra = []): JsonResponse
    {
        return response()->json([
            'status' => 'error',
            'reason_code' => $reasonCode,
            'message' => $message,
            'meta' => $extra,
        ], 422);
    }

    /**
     * @return array<string, mixed>
     */
    /**
     * Brand logo stored with the transaction by the provider flow (gift card
     * product, airtime operator, biller), if any.
     *
     * @param  array<string, mixed>  $meta
     */
    private function historyLogoForTransaction(array $meta): ?string
    {
        $candidates = [
            $meta['logo_url'] ?? null,
            $meta['operator_logo_url'] ?? null,
            is_array($meta['logo_urls'] ?? null) ? ($meta['logo_urls'][0] ?? null) : null,
        ];

        foreach ($candidates as $candidate) {
            $url = trim((string) $candidate);
            if (str_starts_with($url, 'https://') || str_starts_with($url, 'http://')) {
                return $url;
            }
        }

        return null;
    }

    private function serializeRecipient(User $recipient, User $viewer, ?bool $favorite = null): array
    {
        $isVerified = $this->isRecipientVerified($recipient);
        $isFavorite = $favorite ?? $this->isFavoriteRecipient($viewer, $recipient);

        return [
            'id' => 'recipient-'.$recipient->id,
            'username' => $recipient->username,
            'mobile' => $recipient->phone,
            'display_name' => $recipient->name,
            'avatar_url' => PublicAsset::url($recipient->profile_photo_path),
            'country_code' => $recipient->country_code,
            'dial_code' => $recipient->dial_code,
            'identifiers' => [
                'username' => $recipient->username ? '@'.ltrim((string) $recipient->username, '@') : null,
                'mobile' => $recipient->phone ?: null,
            ],
            'type' => 'USER',
            'is_favorite' => $isFavorite,
            'is_verified' => $isVerified,
            'verification_state' => $isVerified ? 'verified' : 'basic',
        ];
    }

    private function isRecipientVerified(User $recipient): bool
    {
        $accountStatus = strtolower(trim((string) $recipient->account_status));
        $emailVerified = $recipient->email_verified_at !== null;
        $mobilePresent = trim((string) $recipient->phone) !== '';

        return $accountStatus === 'active' && ($emailVerified || $mobilePresent);
    }

    private function isFavoriteRecipient(User $viewer, User $recipient): bool
    {
        return RecipientFavorite::query()
            ->where('user_id', $viewer->id)
            ->where('recipient_user_id', $recipient->id)
            ->exists();
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeSendMoneyHistory(Transaction $tx): array
    {
        $meta = $this->transactionContext->mergedMeta($tx);
        $counterparty = is_array($meta['counterparty'] ?? null) ? $meta['counterparty'] : [];
        $amount = (float) $tx->amount;
        $fee = (float) $tx->fee;
        $netAmount = (float) $tx->net_amount;
        $counterpartyName = (string) (
            $counterparty['name']
            ?? $counterparty['username']
            ?? $counterparty['mobile']
            ?? 'Recipient'
        );
        $status = (string) $tx->status;
        $createdAt = optional($tx->created_at)?->toIso8601String();

        return [
            'trx' => (string) $tx->tx_ref,
            'trx_type' => '-',
            'amount' => abs($amount),
            'charge' => $fee,
            'total_amount' => abs($amount),
            'final_amount' => abs($netAmount),
            'remark' => 'send_money',
            'details' => 'Sent to '.$counterpartyName,
            'status' => $status,
            'status_text' => $status,
            'created_at' => $createdAt,
            'created_at_diff' => $createdAt,
            'note' => $meta['note'] ?? $tx->description,
            'reference' => (string) $tx->tx_ref,
            'other_data' => [
                'title' => 'Send Money',
                'subtitle' => $meta['note'] ?? $status,
                'note' => $meta['note'] ?? null,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeTransaction(Transaction $tx, ?array $mergedMeta = null): array
    {
        $meta = $mergedMeta ?? $this->transactionContext->mergedMeta($tx);
        $counterparty = is_array($meta['counterparty'] ?? null) ? $meta['counterparty'] : null;
        $balanceSnapshot = $this->resolveBalanceSnapshot($tx, $meta);
        $statusLifecycle = $this->buildStatusLifecycle($tx, $meta);
        $authMethod = trim((string) ($meta['auth_method'] ?? ($meta['risk']['auth_method'] ?? '')));
        $recipientVerificationState = trim((string) (
            $meta['recipient_verification_state']
            ?? (is_array($counterparty) ? ($counterparty['verification_state'] ?? '') : '')
        ));
        $detailDestination = $this->resolveTransactionDetailDestination($tx, $meta);
        $normalizedType = strtolower(trim((string) $tx->type));

        return [
            'id' => $tx->id,
            'reference' => $tx->tx_ref,
            'direction' => $tx->direction,
            'amount' => (float) $tx->amount,
            'fee' => (float) $tx->fee,
            'net_amount' => (float) $tx->net_amount,
            'currency' => (string) $tx->currency,
            'type' => $tx->type,
            'status' => $tx->status,
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'posted_at' => optional($tx->created_at)?->toIso8601String(),
            'note' => $meta['note'] ?? $tx->description,
            'counterparty' => $counterparty,
            'provider_reference' => $this->resolveProviderReference($meta),
            'auth_method' => $authMethod !== '' ? $authMethod : null,
            'recipient_verification_state' => $recipientVerificationState !== '' ? $recipientVerificationState : null,
            'pre_balance' => $balanceSnapshot['pre_balance'],
            'post_balance' => $balanceSnapshot['post_balance'],
            'balance_currency' => $balanceSnapshot['currency'],
            'status_lifecycle' => $statusLifecycle,
            'next_actions' => $this->buildTransactionNextActions($tx, $statusLifecycle, $meta),
            'category' => $this->historyCategoryForType($normalizedType),
            'title' => $this->historyTitleForTransaction($tx, $meta),
            'subtitle' => $this->historySubtitleForTransaction($tx, $meta),
            'icon' => $this->historyIconForTransaction($normalizedType, (string) $tx->direction),
            'logo_url' => $this->historyLogoForTransaction($meta),
            'detail_screen' => $detailDestination['screen'],
            'detail_reference' => $detailDestination['reference'],
            'metadata' => $meta,
            'coupon' => [
                'coupon_code' => $meta['coupon_code'] ?? null,
                'coupon_discount' => $meta['coupon_discount'] ?? null,
                'original_amount' => $meta['original_amount'] ?? null,
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     */
    private function applyTransactionHistoryFilters($query, array $validated): void
    {
        if (! empty($validated['type'])) {
            $query->whereRaw('UPPER(type) = ?', [strtoupper((string) $validated['type'])]);
        }

        if (! empty($validated['currency'])) {
            $query->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }

        $direction = strtolower(trim((string) ($validated['direction'] ?? 'all')));
        if (in_array($direction, ['credit', 'debit'], true)) {
            $query->where('direction', $direction);
        }

        $status = trim((string) ($validated['status'] ?? ''));
        if ($status !== '' && strtolower($status) !== 'all') {
            $query->whereRaw('LOWER(status) = ?', [strtolower($status)]);
        }

        $category = strtolower(trim((string) ($validated['category'] ?? 'all')));
        if ($category !== '' && $category !== 'all') {
            $types = $this->typesForHistoryCategory($category);
            if ($types !== []) {
                $query->whereIn('type', $types);
            }
        }

        $search = strtolower(trim((string) ($validated['search'] ?? '')));
        if ($search !== '') {
            $this->transactionReporting->applySearchFilter($query, $search, true);
        }
    }

    /**
     * @param  \Illuminate\Support\Collection<int, Transaction>  $rows
     * @return array<string, mixed>
     */
    private function buildTransactionHistorySummary($rows, string $displayCurrency): array
    {
        $credit = 0.0;
        $debit = 0.0;
        $pending = 0;
        $failed = 0;
        $completed = 0;
        $latestAt = null;

        foreach ($rows as $tx) {
            if (! $tx instanceof Transaction) {
                continue;
            }

            $convertedAmount = $this->walletFlow->convertAmount(
                abs((float) $tx->amount),
                (string) $tx->currency,
                $displayCurrency,
            );

            if (strtolower((string) $tx->direction) === 'debit') {
                $debit += $convertedAmount;
            } else {
                $credit += $convertedAmount;
            }

            $status = strtolower(trim((string) $tx->status));
            if (str_contains($status, 'pending') || str_contains($status, 'review') || str_contains($status, 'process')) {
                $pending++;
            } elseif (str_contains($status, 'fail') || str_contains($status, 'reject') || str_contains($status, 'cancel') || str_contains($status, 'error')) {
                $failed++;
            } else {
                $completed++;
            }

            $txCreatedAt = optional($tx->created_at)?->toIso8601String();
            if ($txCreatedAt !== null && ($latestAt === null || strtotime($txCreatedAt) > strtotime($latestAt))) {
                $latestAt = $txCreatedAt;
            }
        }

        $credit = round($credit, 2);
        $debit = round($debit, 2);

        return [
            'display_currency' => strtoupper($displayCurrency),
            'total_count' => $rows->count(),
            'total_volume' => round($credit + $debit, 2),
            'total_in' => $credit,
            'total_out' => $debit,
            'net_flow' => round($credit - $debit, 2),
            'pending_count' => $pending,
            'failed_count' => $failed,
            'completed_count' => $completed,
            'last_activity_at' => $latestAt,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function buildTransactionHistoryFilterMeta(User $user): array
    {
        $rows = $user->transactions()
            ->get(['type', 'status']);

        $categoryCounts = [
            'wallet' => 0,
            'payments' => 0,
            'banking' => 0,
            'growth' => 0,
        ];
        $statusCounts = [
            'pending' => 0,
            'completed' => 0,
            'failed' => 0,
        ];
        $typeCounts = [];

        foreach ($rows as $row) {
            if (! $row instanceof Transaction) {
                continue;
            }

            $type = strtolower(trim((string) $row->type));
            $category = $this->historyCategoryForType($type);
            if (isset($categoryCounts[$category])) {
                $categoryCounts[$category]++;
            }

            $typeCounts[$type] = (int) ($typeCounts[$type] ?? 0) + 1;

            $status = strtolower(trim((string) $row->status));
            if (str_contains($status, 'pending') || str_contains($status, 'review') || str_contains($status, 'process')) {
                $statusCounts['pending']++;
            } elseif (str_contains($status, 'fail') || str_contains($status, 'reject') || str_contains($status, 'cancel') || str_contains($status, 'error')) {
                $statusCounts['failed']++;
            } else {
                $statusCounts['completed']++;
            }
        }

        $categoryOptions = [
            ['value' => 'all', 'label' => 'All', 'count' => $rows->count()],
            ['value' => 'wallet', 'label' => 'Wallet', 'count' => $categoryCounts['wallet']],
            ['value' => 'payments', 'label' => 'Payments', 'count' => $categoryCounts['payments']],
            ['value' => 'banking', 'label' => 'Banking', 'count' => $categoryCounts['banking']],
            ['value' => 'growth', 'label' => 'Growth', 'count' => $categoryCounts['growth']],
        ];

        return [
            'categories' => $categoryOptions,
            'directions' => [
                ['value' => 'all', 'label' => 'All'],
                ['value' => 'credit', 'label' => 'Money In'],
                ['value' => 'debit', 'label' => 'Money Out'],
            ],
            'statuses' => [
                ['value' => 'all', 'label' => 'All', 'count' => $rows->count()],
                ['value' => 'pending', 'label' => 'Pending', 'count' => $statusCounts['pending']],
                ['value' => 'completed', 'label' => 'Completed', 'count' => $statusCounts['completed']],
                ['value' => 'failed', 'label' => 'Failed', 'count' => $statusCounts['failed']],
            ],
            'order' => [
                ['value' => 'latest', 'label' => 'Latest'],
                ['value' => 'oldest', 'label' => 'Oldest'],
            ],
            'types' => collect($typeCounts)
                ->sortKeys()
                ->map(fn (int $count, string $type): array => [
                    'value' => $type,
                    'label' => $this->historyTitleForType($type),
                    'count' => $count,
                ])
                ->values()
                ->all(),
        ];
    }

    /**
     * @return list<string>
     */
    private function typesForHistoryCategory(string $category): array
    {
        return $this->taxonomy->typesForCategory($category);
    }

    private function historyCategoryForType(string $type): string
    {
        return $this->taxonomy->categoryForType($type);
    }

    private function historyTitleForTransaction(Transaction $tx, array $meta): string
    {
        $type = strtolower(trim((string) $tx->type));
        if ($type === 'transfer') {
            return strtolower((string) $tx->direction) === 'credit' ? 'Received Money' : 'Send Money';
        }

        return $this->historyTitleForType($type);
    }

    private function historyTitleForType(string $type): string
    {
        return $this->taxonomy->titleForType($type);
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function historySubtitleForTransaction(Transaction $tx, array $meta): string
    {
        $counterparty = is_array($meta['counterparty'] ?? null) ? $meta['counterparty'] : [];
        $type = strtolower(trim((string) $tx->type));

        $candidates = match ($type) {
            'transfer' => [
                $counterparty['name'] ?? null,
                isset($counterparty['username']) ? '@'.ltrim((string) $counterparty['username'], '@') : null,
                $counterparty['mobile'] ?? null,
                $meta['note'] ?? null,
            ],
            'bank_transfer' => [
                $meta['account_name'] ?? null,
                $meta['bank_name'] ?? null,
                $meta['masked_account_number'] ?? null,
            ],
            'remittance' => [
                $meta['recipient_name'] ?? null,
                $meta['corridor_country'] ?? null,
                $meta['delivery_method_label'] ?? null,
            ],
            'gift_card' => [
                $meta['brand_name'] ?? null,
                $meta['product_name'] ?? null,
                $meta['recipient_email'] ?? null,
            ],
            'donation' => [
                $meta['campaign_name'] ?? null,
                $meta['organization_name'] ?? null,
                $meta['cause'] ?? null,
            ],
            'mfs' => [
                $meta['provider_name'] ?? null,
                $meta['masked_account_number'] ?? null,
            ],
            'microfinance' => [
                $meta['member_name'] ?? null,
                $meta['provider_name'] ?? null,
            ],
            'education_fee' => [
                $meta['institution'] ?? null,
                $meta['student_id'] ?? null,
            ],
            'airtime' => [
                $meta['operator_name'] ?? null,
                $meta['phone_number'] ?? null,
            ],
            'loan', 'loan_repayment' => [
                $meta['offer_label'] ?? null,
                $meta['loan_label'] ?? null,
            ],
            'savings', 'savings_due_payment', 'savings_maturity' => [
                $meta['plan_name'] ?? null,
                $meta['partner_name'] ?? null,
                $meta['account_number'] ?? null,
            ],
            'investment', 'investment_return', 'investment_exit', 'investment_cancel', 'investment_maturity' => [
                $meta['offer_label'] ?? null,
                $meta['subtitle'] ?? null,
            ],
            default => [
                $meta['note'] ?? null,
                $tx->description,
            ],
        };

        foreach ($candidates as $candidate) {
            if (! is_scalar($candidate)) {
                continue;
            }
            $value = trim((string) $candidate);
            if ($value !== '') {
                return $value;
            }
        }

        return trim((string) ($tx->description ?? 'Wallet transaction')) ?: 'Wallet transaction';
    }

    private function historyIconForTransaction(string $type, string $direction): string
    {
        return $this->taxonomy->iconForType($type, $direction);
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array{screen:string,reference:string}
     */
    private function resolveTransactionDetailDestination(Transaction $tx, array $meta): array
    {
        $type = strtolower(trim((string) $tx->type));

        if ($type === 'bank_transfer') {
            return ['screen' => 'BankTransferTransactionDetailsScreen', 'reference' => (string) $tx->tx_ref];
        }
        if ($type === 'remittance') {
            return ['screen' => 'RemittanceTransactionDetailsScreen', 'reference' => (string) $tx->tx_ref];
        }
        if ($type === 'donation') {
            return ['screen' => 'DonationTransactionDetailsScreen', 'reference' => (string) $tx->tx_ref];
        }
        if ($type === 'mfs') {
            return ['screen' => 'MfsTransactionDetailsScreen', 'reference' => (string) $tx->tx_ref];
        }
        if ($type === 'microfinance') {
            return ['screen' => 'MicroFinanceTransactionDetailsScreen', 'reference' => (string) $tx->tx_ref];
        }
        if ($type === 'gift_card') {
            return ['screen' => 'GiftDetailsScreen', 'reference' => (string) $tx->tx_ref];
        }
        if (str_starts_with($type, 'loan')) {
            $reference = trim((string) ($meta['parent_loan_reference'] ?? $tx->tx_ref));

            return ['screen' => 'LoanDetailsScreen', 'reference' => $reference !== '' ? $reference : (string) $tx->tx_ref];
        }
        if (str_starts_with($type, 'savings')) {
            $reference = trim((string) ($meta['savings_reference'] ?? $tx->tx_ref));

            return ['screen' => 'SavingsDetailsScreen', 'reference' => $reference !== '' ? $reference : (string) $tx->tx_ref];
        }
        if (str_starts_with($type, 'investment')) {
            $reference = trim((string) ($meta['parent_investment_reference'] ?? $tx->tx_ref));

            return ['screen' => 'InvestmentDetailsScreen', 'reference' => $reference !== '' ? $reference : (string) $tx->tx_ref];
        }

        return ['screen' => 'TransactionDetailsScreen', 'reference' => (string) $tx->tx_ref];
    }
}
