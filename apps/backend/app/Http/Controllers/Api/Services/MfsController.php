<?php

namespace App\Http\Controllers\Api\Services;

use App\Http\Controllers\Api\Concerns\ListsServiceHistory;
use App\Http\Controllers\Api\Concerns\PresentsServiceTransactions;
use App\Http\Controllers\Controller;
use App\Models\MfsTransfer;
use App\Models\Transaction;
use App\Models\User;
use App\Services\MfsLifecycleService;
use App\Services\ServiceCatalog;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Sending to mobile wallets: the wallets, a quote, the transfer, history and tracking.
 */
class MfsController extends Controller
{
    use ListsServiceHistory;
    use PresentsServiceTransactions;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly MfsLifecycleService $mfsLifecycle,
        private readonly ServiceCatalog $catalog,
    ) {}

    public function mfsCreate(Request $request): JsonResponse
    {
        $this->mfsLifecycle->processDueTransfersForUser($request->user());
        $walletSummary = $this->walletFlow->summarizeWallets($request->user());
        $catalog = array_values($this->catalog->mfsProviderCatalog());
        $recentRecipients = MfsTransfer::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->limit(20)
            ->get()
            ->map(fn (MfsTransfer $row): ?array => $row->transaction instanceof Transaction
                ? $this->serializeTransaction($row->transaction)
                : null)
            ->filter()
            ->filter(function (array $item): bool {
                $provider = trim((string) ($item['provider_name'] ?? data_get($item, 'meta.provider_name') ?? ''));
                $accountNumber = trim((string) ($item['account_number'] ?? data_get($item, 'meta.account_number') ?? ''));

                return $provider !== '' && $accountNumber !== '';
            })
            ->map(function (array $item): array {
                return [
                    'reference' => $item['reference'] ?? null,
                    'provider_id' => (string) ($item['provider_id'] ?? data_get($item, 'meta.provider_id') ?? ''),
                    'provider_name' => (string) ($item['provider_name'] ?? data_get($item, 'meta.provider_name') ?? ''),
                    'account_number' => (string) ($item['account_number'] ?? data_get($item, 'meta.account_number') ?? ''),
                    'masked_account_number' => (string) ($item['masked_account_number'] ?? data_get($item, 'meta.masked_account_number') ?? ''),
                    'recipient_name' => (string) ($item['recipient_name'] ?? data_get($item, 'meta.recipient_name') ?? ''),
                    'service_type' => (string) ($item['service_type_label'] ?? $item['service_type'] ?? data_get($item, 'meta.service_type') ?? 'Send'),
                    'wallet_type' => (string) ($item['wallet_type'] ?? data_get($item, 'meta.wallet_type') ?? 'Personal'),
                    'purpose' => (string) ($item['purpose'] ?? data_get($item, 'meta.purpose') ?? 'Personal'),
                    'payout_amount' => (float) ($item['payout_amount'] ?? 0),
                    'payout_currency' => (string) ($item['payout_currency'] ?? 'BDT'),
                    'created_at_diff' => $item['created_at_diff'] ?? null,
                ];
            })
            ->unique(fn (array $item): string => strtolower(implode('|', [
                $item['provider_id'] ?: $item['provider_name'],
                $item['account_number'],
                $item['service_type'],
                $item['wallet_type'],
            ])))
            ->values()
            ->take(8)
            ->all();

        return response()->json([
            'providers' => $catalog,
            'service_types' => ['Send'],
            'purposes' => $this->catalog->mfsPurposeCatalog(),
            'recent_recipients' => $recentRecipients,
            'payout_currency' => 'BDT',
            'source' => [
                'wallet' => $walletSummary['wallet'],
                'wallets' => $walletSummary['wallets'],
                'supported_currencies' => $walletSummary['supported_currencies'],
                'active_currency' => $walletSummary['active_currency'],
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $walletSummary['active_currency'],
        ]);
    }

    public function mfsPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'provider_id' => ['nullable', 'string', 'max:120'],
            'provider_name' => ['nullable', 'string', 'max:160'],
            'service_type' => ['nullable', 'string', 'max:80'],
            'wallet_type' => ['nullable', 'string', 'max:80'],
            'account_number' => ['required', 'string', 'max:40'],
            'recipient_name' => ['nullable', 'string', 'max:120'],
            'purpose' => ['required', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $quote = $this->buildMfsQuote($request->user(), $validated, false);

        return response()->json([
            'provider' => $quote['provider'],
            'recipient' => $quote['recipient'],
            'quote' => $quote['quote'],
        ]);
    }

    public function mfsStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'provider_id' => ['nullable', 'string', 'max:120'],
            'provider_name' => ['nullable', 'string', 'max:160'],
            'service_type' => ['nullable', 'string', 'max:80'],
            'wallet_type' => ['nullable', 'string', 'max:80'],
            'account_number' => ['required', 'string', 'max:40'],
            'recipient_name' => ['nullable', 'string', 'max:120'],
            'purpose' => ['required', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'between:3,4'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $user = $request->user();
        TransactionPin::verify($user, (string) $validated['pin']);
        $quote = $this->buildMfsQuote($user, $validated, true);
        $wallet = $quote['wallet_model'];
        $provider = $quote['provider'];
        $recipient = $quote['recipient'];
        $sourceCurrency = (string) ($quote['quote']['source_currency'] ?? $wallet->currency);
        $sourceAmount = round((float) ($quote['quote']['source_amount'] ?? 0), 2);
        $sourceFee = round((float) ($quote['quote']['source_fee'] ?? 0), 2);
        $totalDebit = round((float) ($quote['quote']['total_debit'] ?? 0), 2);
        $payoutAmount = round((float) ($quote['quote']['payout_amount'] ?? 0), 2);
        $submittedAt = now();
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your MFS transfer request was submitted successfully.',
                'at' => $submittedAt->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'validation',
                'label' => 'Recipient Validation',
                'description' => 'NyZen is validating the recipient wallet and service configuration.',
                'at' => null,
                'state' => 'active',
            ],
            [
                'code' => 'processing',
                'label' => 'Wallet Processing',
                'description' => 'The selected wallet operations channel will process the request.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The selected wallet provider confirms the transfer as settled.',
                'at' => null,
                'state' => 'todo',
            ],
        ];
        $manualStatusSchedule = [
            'submitted_at' => $submittedAt->toIso8601String(),
            'validation_at' => $submittedAt->copy()->addMinutes(1)->toIso8601String(),
            'provider_processing_at' => $submittedAt->copy()->addMinutes(3)->toIso8601String(),
            'completed_at' => $submittedAt->copy()->addMinutes((int) ($quote['quote']['completion_minutes'] ?? 8))->toIso8601String(),
        ];

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'mfs',
            'debit',
            $sourceAmount,
            $sourceFee,
            -$totalDebit,
            $validated['note'] ?? 'MFS transfer submitted',
            [
                'provider' => $provider['name'],
                'provider_id' => $provider['id'],
                'provider_name' => $provider['name'],
                'provider_code' => $provider['code'] ?? null,
                'provider_location' => $provider['location'] ?? null,
                'provider_color' => $provider['color'] ?? null,
                'provider_icon' => $provider['icon'] ?? null,
                'service_type' => $recipient['service_type'],
                'service_type_label' => $recipient['service_type'],
                'wallet_type' => $recipient['wallet_type'],
                'account_number' => $recipient['account_number'],
                'masked_account_number' => $recipient['masked_account_number'],
                'recipient_name' => $recipient['recipient_name'],
                'purpose' => $recipient['purpose'],
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'source_total_debit' => $totalDebit,
                'payout_currency' => 'BDT',
                'payout_amount' => $payoutAmount,
                'recipient_gets' => $payoutAmount,
                'service_fee_bdt' => (float) ($quote['quote']['fee_bdt'] ?? 0),
                'service_fee_currency' => 'BDT',
                'fx_rate' => (float) ($quote['quote']['fx_rate'] ?? 1),
                'fx_label' => (string) ($quote['quote']['fx_label'] ?? ''),
                'settlement_eta' => (string) ($quote['quote']['settlement_eta'] ?? 'Processing within 10 minutes'),
                'timeline' => $timeline,
                'processing_model' => 'manual_mfs_processing',
                'manual_status_schedule' => $manualStatusSchedule,
                'last_status_code' => 'pending_review',
                'last_status_update_at' => $submittedAt->toIso8601String(),
                'last_status_note' => 'Awaiting recipient validation.',
                'counterparty' => [
                    'type' => 'MFS',
                    'name' => $provider['name'],
                    'account' => $recipient['masked_account_number'],
                ],
                'note' => $validated['note'] ?? null,
            ],
            'pending_review',
        );
        $displayBalance = (float) $this->walletFlow->displayBalance($wallet->fresh(), $sourceCurrency);

        return response()->json([
            'mfs' => [
                'mfs_id' => 'mfs-'.$tx->id,
                'amount' => $payoutAmount,
                'wallet_debit_amount' => $totalDebit,
                'wallet_debit_currency' => $sourceCurrency,
                'charge' => $sourceFee,
                'status' => 'PENDING_REVIEW',
                'status_text' => 'Pending Review',
                'created_at' => optional($tx->created_at)?->toIso8601String(),
                'provider' => $provider['name'],
                'wallet_type' => $recipient['wallet_type'],
                'service_type' => $recipient['service_type'],
                'account_number' => $recipient['masked_account_number'],
                'recipient_name' => $recipient['recipient_name'],
                'timeline' => $timeline,
            ],
            'transaction' => $this->serializeTransaction($tx),
            'new_balance' => $displayBalance,
            'preview' => $quote['quote'],
            'receipt' => [
                'verification_hash' => hash('sha256', $tx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    public function mfsHistory(Request $request): JsonResponse
    {
        $this->mfsLifecycle->processDueTransfersForUser($request->user());

        return $this->historyByType($request, 'mfs', 'mfs_transfers');
    }

    /**
     * Whose name a wallet number or UPI ID is registered to. No wallet provider that answers this
     * is connected yet, so it says so plainly rather than inventing a name.
     */
    public function mfsVerifyAccount(Request $request): JsonResponse
    {
        $request->validate([
            'country' => ['required', 'string', 'size:2'],
            'provider_id' => ['required', 'string', 'max:60'],
            'account_number' => ['required', 'string', 'max:80'],
        ]);

        return response()->json([
            'status' => 'unavailable',
            'message' => 'This wallet cannot confirm the account holder\'s name yet.',
        ]);
    }

    public function mfsCancel(Request $request, string $id): JsonResponse
    {
        $transaction = $request->user()->transactions()
            ->where('type', 'mfs')
            ->where(fn ($query) => $query->where('tx_ref', urldecode($id))->orWhere('id', $id))
            ->firstOrFail();

        $this->mfsLifecycle->cancelByUser($transaction);

        return $this->detailsByType($request, 'mfs', (string) $transaction->tx_ref, 'mfs');
    }

    public function mfsDetails(Request $request, string $id): JsonResponse
    {
        $this->mfsLifecycle->processDueTransfersForUser($request->user());

        return $this->detailsByType($request, 'mfs', $id, 'mfs');
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function buildMfsQuote(User $user, array $validated, bool $enforceBalance = true): array
    {
        $sourceCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2);
        $providers = $this->catalog->mfsProviderCatalog();
        $providerId = strtolower(trim((string) ($validated['provider_id'] ?? '')));
        $providerName = strtolower(trim((string) ($validated['provider_name'] ?? '')));
        $provider = $providers[$providerId] ?? collect($providers)->first(function (array $item) use ($providerId, $providerName): bool {
            return strtolower((string) ($item['id'] ?? '')) === $providerId
                || strtolower((string) ($item['code'] ?? '')) === $providerId
                || strtolower((string) ($item['name'] ?? '')) === $providerName;
        });

        if (! is_array($provider)) {
            throw ValidationException::withMessages([
                'provider_id' => ['The selected mobile wallet provider is unavailable.'],
            ]);
        }

        $requestedServiceType = trim((string) ($validated['service_type'] ?? ''));
        if ($requestedServiceType !== '' && strtolower($requestedServiceType) !== 'send') {
            throw ValidationException::withMessages([
                'service_type' => ['Only personal wallet transfer is available for MFS.'],
            ]);
        }

        $serviceType = 'Send';
        $serviceOptions = collect((array) ($provider['service_types'] ?? []))
            ->filter(fn ($row): bool => is_array($row) && strtolower(trim((string) ($row['label'] ?? ''))) === 'send')
            ->values();
        $serviceConfig = $serviceOptions->first();

        if (! is_array($serviceConfig)) {
            throw ValidationException::withMessages([
                'service_type' => ['Only personal wallet transfer is available for this wallet provider.'],
            ]);
        }

        $requestedWalletType = trim((string) ($validated['wallet_type'] ?? ''));
        if ($requestedWalletType !== '' && strtolower($requestedWalletType) !== 'personal') {
            throw ValidationException::withMessages([
                'wallet_type' => ['Only personal wallet transfer is available for MFS.'],
            ]);
        }
        $walletType = 'Personal';

        $purpose = trim((string) ($validated['purpose'] ?? ''));
        if ($purpose === '' || ! in_array($purpose, $this->catalog->mfsPurposeCatalog(), true)) {
            throw ValidationException::withMessages([
                'purpose' => ['Select a valid transfer purpose.'],
            ]);
        }

        $accountNumber = preg_replace('/\\s+/', '', trim((string) ($validated['account_number'] ?? ''))) ?: '';
        if (! preg_match('/^(?:\\+?88)?01[3-9]\\d{8}$/', $accountNumber)) {
            throw ValidationException::withMessages([
                'account_number' => ['Enter a valid Bangladesh mobile wallet number.'],
            ]);
        }

        $recipientName = trim((string) ($validated['recipient_name'] ?? ''));
        $amount = round((float) ($validated['amount'] ?? 0), 2);
        $payoutCurrency = 'BDT';
        $minAmount = round((float) ($serviceConfig['min_amount'] ?? 1), 2);
        $maxAmount = round((float) ($serviceConfig['max_amount'] ?? 25000), 2);
        if ($amount < $minAmount || $amount > $maxAmount) {
            throw ValidationException::withMessages([
                'amount' => [sprintf(
                    'The selected service allows transfers between %.2f %s and %.2f %s.',
                    $minAmount,
                    $payoutCurrency,
                    $maxAmount,
                    $payoutCurrency,
                )],
            ]);
        }

        $feeBdt = round((float) ($serviceConfig['fee_bdt'] ?? 0), 2);
        $sourceAmount = round($this->walletFlow->convertAmount($amount, $payoutCurrency, $sourceCurrency), 2);
        $sourceFee = round($this->walletFlow->convertAmount($feeBdt, $payoutCurrency, $sourceCurrency), 2);
        $totalDebit = round($sourceAmount + $sourceFee, 2);
        $postTransferBalance = round($availableBalance - $totalDebit, 2);
        $fxRate = round($this->walletFlow->convertAmount(1, $sourceCurrency, $payoutCurrency), 8);

        if ($enforceBalance && $postTransferBalance < 0) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. The recipient wallet will receive %.2f %s, but total wallet debit will be %.2f %s. Your available balance is %.2f %s.',
                        $amount,
                        $payoutCurrency,
                        $totalDebit,
                        $sourceCurrency,
                        $availableBalance,
                        $sourceCurrency,
                    ),
                ],
            ]);
        }

        $completionMinutes = 8;

        return [
            'provider' => $provider,
            'recipient' => [
                'account_number' => $accountNumber,
                'masked_account_number' => $this->maskMfsValue($accountNumber, 4),
                'recipient_name' => $recipientName !== '' ? $recipientName : null,
                'service_type' => $serviceType,
                'wallet_type' => $walletType,
                'purpose' => $purpose,
            ],
            'quote' => [
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'total_debit' => $totalDebit,
                'payout_currency' => $payoutCurrency,
                'payout_amount' => $amount,
                'recipient_gets' => $amount,
                'fee_bdt' => $feeBdt,
                'fx_rate' => $fxRate,
                'fx_label' => sprintf('1 %s = %.4f %s', strtoupper($sourceCurrency), $fxRate, $payoutCurrency),
                'settlement_eta' => (string) ($serviceConfig['eta'] ?? 'Processing within 10 minutes'),
                'available_balance' => $availableBalance,
                'post_transfer_balance' => $postTransferBalance,
                'service_type' => $serviceType,
                'wallet_type' => $walletType,
                'processing_model' => 'manual_mfs_processing',
                'completion_minutes' => $completionMinutes,
            ],
            'wallet_model' => $wallet,
        ];
    }

    private function maskMfsValue(string $value, int $visibleDigits = 4): string
    {
        $raw = trim($value);
        if ($raw === '') {
            return '';
        }

        return Str::mask($raw, '•', 0, max(0, strlen($raw) - $visibleDigits));
    }
}
