<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AirtimeTopup;
use App\Models\DonationPayment;
use App\Models\EducationFeePayment;
use App\Models\KycSubmission;
use App\Models\Loan;
use App\Models\LoanRepayment;
use App\Models\MfsTransfer;
use App\Models\MicrofinancePayment;
use App\Models\RemittanceBeneficiary;
use App\Models\RemittanceQuote;
use App\Models\RemittanceStatusLog;
use App\Models\ServiceCatalogItem;
use App\Models\Transaction;
use App\Models\User;
use App\Services\LoanBillingService;
use App\Services\MfsLifecycleService;
use App\Services\MicrofinanceLifecycleService;
use App\Services\ReloadlyAirtimeService;
use App\Services\RemittanceLifecycleService;
use App\Services\TransactionDomainSyncService;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ServiceModuleController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly LoanBillingService $loanBilling,
        private readonly MfsLifecycleService $mfsLifecycle,
        private readonly MicrofinanceLifecycleService $microfinanceLifecycle,
        private readonly RemittanceLifecycleService $remittanceLifecycle,
        private readonly ReloadlyAirtimeService $reloadlyAirtime,
        private readonly TransactionDomainSyncService $domainSync,
    ) {}

    public function airtimeCountries(): JsonResponse
    {
        if ($this->reloadlyAirtime->isConfigured()) {
            try {
                $countries = $this->reloadlyAirtime->countries();
                if ($countries !== []) {
                    return response()->json([
                        'countries' => $countries,
                        'provider' => 'reloadly',
                    ]);
                }
            } catch (\Throwable) {
                // Fallback to local catalog when provider catalog is temporarily unavailable.
            }
        }

        $catalog = $this->catalogItems('airtime', 'country')
            ->map(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];

                return [
                    'iso_name' => strtoupper((string) ($meta['iso_name'] ?? $item->code ?? '')),
                    'name' => $item->title,
                    'calling_codes' => array_values(array_filter((array) ($meta['calling_codes'] ?? []))),
                    'currency_code' => strtoupper((string) ($meta['currency_code'] ?? 'USD')),
                ];
            })
            ->filter(static fn (array $row): bool => $row['iso_name'] !== '' && $row['name'] !== '')
            ->values();

        if ($catalog->isNotEmpty()) {
            return response()->json([
                'countries' => $catalog,
            ]);
        }

        return response()->json([
            'countries' => [
                ['iso_name' => 'BD', 'name' => 'Bangladesh', 'calling_codes' => ['880'], 'currency_code' => 'BDT'],
                ['iso_name' => 'US', 'name' => 'United States', 'calling_codes' => ['1'], 'currency_code' => 'USD'],
                ['iso_name' => 'GB', 'name' => 'United Kingdom', 'calling_codes' => ['44'], 'currency_code' => 'GBP'],
            ],
            'provider' => 'fallback',
        ]);
    }

    public function airtimeOperatorsByCountry(Request $request, string $countryCode): JsonResponse
    {
        $country = strtoupper(trim($countryCode));
        if ($this->reloadlyAirtime->isConfigured()) {
            try {
                $activeCurrency = $this->walletFlow->resolveCurrency($request->user());
                $supportedWalletCodes = $this->supportedWalletCodes($activeCurrency);
                $operators = collect($this->reloadlyAirtime->operatorsByCountry($country))
                    ->map(fn (array $operator): array => $this->normalizeProviderOperatorForWallet(
                        $operator,
                        $activeCurrency,
                        $supportedWalletCodes,
                    ))
                    ->values()
                    ->all();

                return response()->json([
                    'country' => $country,
                    'operators' => $operators,
                    'provider' => 'reloadly',
                    'wallet_currency' => $activeCurrency,
                ]);
            } catch (\Throwable) {
                // Fall back to local operators when provider catalog is unavailable.
            }
        }

        $catalog = $this->catalogItems('airtime', 'operator')
            ->filter(function (ServiceCatalogItem $item) use ($country): bool {
                $meta = is_array($item->meta) ? $item->meta : [];
                $rowCountry = strtoupper((string) ($meta['country_code'] ?? ''));

                return $rowCountry === '' || $rowCountry === $country;
            })
            ->map(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $id = (int) ($meta['operator_id'] ?? $item->id);

                return [
                    'id' => $id > 0 ? $id : (int) $item->id,
                    'name' => $item->title,
                    'suggested_amounts' => array_values(array_map('floatval', (array) ($meta['suggested_amounts'] ?? []))),
                    'fixed_amounts' => array_values(array_map('floatval', (array) ($meta['fixed_amounts'] ?? []))),
                ];
            })
            ->values();

        if ($catalog->isNotEmpty()) {
            return response()->json([
                'country' => $country,
                'operators' => $catalog,
            ]);
        }

        $operators = [
            ['id' => 1, 'name' => 'Operator One', 'suggested_amounts' => [10, 20, 50, 100], 'fixed_amounts' => [10, 20, 50, 100]],
            ['id' => 2, 'name' => 'Operator Two', 'suggested_amounts' => [15, 30, 60, 120], 'fixed_amounts' => [15, 30, 60, 120]],
        ];

        return response()->json([
            'country' => strtoupper($countryCode),
            'operators' => $operators,
            'provider' => 'fallback',
        ]);
    }

    public function airtimeDetectOperator(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'country_code' => ['required', 'string', 'size:2'],
            'phone_number' => ['required', 'string', 'max:25'],
            'calling_code' => ['nullable', 'string', 'max:8'],
        ]);

        $country = strtoupper(trim((string) $validated['country_code']));
        $phoneNumber = preg_replace('/\D+/', '', (string) $validated['phone_number']) ?? '';
        $callingCode = preg_replace('/\D+/', '', (string) ($validated['calling_code'] ?? '')) ?? '';

        if (strlen($phoneNumber) < 6) {
            return response()->json([
                'matched' => false,
                'operator' => null,
                'provider' => $this->reloadlyAirtime->isConfigured() ? 'reloadly' : 'fallback',
                'message' => 'Enter more digits to detect the operator.',
            ]);
        }

        if (! $this->reloadlyAirtime->isConfigured()) {
            return response()->json([
                'matched' => false,
                'operator' => null,
                'provider' => 'fallback',
                'message' => 'Airtime operator detection is unavailable right now.',
            ]);
        }

        try {
            $operator = $this->reloadlyAirtime->detectOperatorForPhone($country, $phoneNumber, $callingCode);
            if (! $operator) {
                return response()->json([
                    'matched' => false,
                    'operator' => null,
                    'provider' => 'reloadly',
                    'message' => 'Operator could not be detected for this number. Select it manually.',
                ]);
            }

            $activeCurrency = $this->walletFlow->resolveCurrency($request->user());
            $supportedWalletCodes = $this->supportedWalletCodes($activeCurrency);
            $normalizedOperator = $this->normalizeProviderOperatorForWallet(
                $operator,
                $activeCurrency,
                $supportedWalletCodes,
            );

            return response()->json([
                'matched' => true,
                'operator' => $normalizedOperator,
                'provider' => 'reloadly',
                'wallet_currency' => $activeCurrency,
                'message' => 'Operator detected successfully.',
            ]);
        } catch (\Throwable $exception) {
            return response()->json([
                'matched' => false,
                'operator' => null,
                'provider' => 'reloadly',
                'message' => $exception->getMessage(),
            ]);
        }
    }

    public function airtimeVerifyReceipt(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'tx' => ['required', 'string', 'max:120'],
            'vh' => ['required', 'string', 'max:200'],
        ]);

        $tx = $request->user()->transactions()
            ->where('type', 'airtime')
            ->where('tx_ref', urldecode((string) $validated['tx']))
            ->first();
        if (! $tx) {
            return response()->json([
                'verified' => false,
                'reason' => 'Transaction not found.',
            ]);
        }

        $meta = is_array($tx->meta) ? $tx->meta : [];
        $providedHash = trim((string) $validated['vh']);
        $expectedHash = hash('sha256', $tx->tx_ref.'|'.$tx->user_id);
        $legacyHash = hash('sha256', $tx->tx_ref);
        $verified = hash_equals($expectedHash, $providedHash)
            || hash_equals($legacyHash, $providedHash)
            || (isset($meta['verification_hash']) && hash_equals((string) $meta['verification_hash'], $providedHash));

        $providerTransactionId = trim((string) ($meta['provider_transaction_id'] ?? ''));
        $providerStatus = trim((string) ($meta['provider_status'] ?? ''));
        if ($providerTransactionId !== '' && $this->reloadlyAirtime->isConfigured()) {
            $providerLookup = $this->reloadlyAirtime->lookupTopup($providerTransactionId);
            if (is_array($providerLookup)) {
                $providerStatus = strtoupper((string) ($providerLookup['provider_status'] ?? $providerStatus));
                $providerLocalStatus = $this->mapReloadlyStatusToLocal($providerStatus);
                $tx = $this->syncAirtimeTransactionFromProvider($request->user(), $tx, $providerLookup);
                $meta = is_array($tx->meta) ? $tx->meta : [];
                $providerStatus = trim((string) ($meta['provider_status'] ?? $providerStatus));
            }
        }

        return response()->json([
            'verified' => $verified,
            'reason' => $verified ? 'Receipt hash is valid.' : 'Receipt hash mismatch.',
            'reference' => $tx->tx_ref,
            'status' => strtoupper((string) $tx->status),
            'provider_status' => $providerStatus !== '' ? $providerStatus : null,
            'provider_transaction_id' => $providerTransactionId !== '' ? $providerTransactionId : null,
            'verification_hash' => $expectedHash,
            'generated_at' => now()->toIso8601String(),
        ]);
    }

    public function airtimeStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'country_code' => ['required', 'string', 'size:2'],
            'phone_number' => ['required', 'string', 'max:25'],
            'operator_id' => ['required', 'integer', 'min:1'],
            'operator_name' => ['nullable', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
            'custom_identifier' => ['nullable', 'string', 'max:120'],
        ]);

        if (! $this->reloadlyAirtime->isConfigured()) {
            throw ValidationException::withMessages([
                'airtime' => ['Reloadly airtime provider is not configured.'],
            ]);
        }

        $user = $request->user();
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);

        $wallet = $this->walletFlow->walletFor($user);
        $amount = round((float) $validated['amount'], 2);
        $availableBalance = round($this->walletFlow->displayBalance($wallet), 2);
        if ($amount > $availableBalance) {
            throw ValidationException::withMessages([
                'amount' => ['Insufficient balance.'],
            ]);
        }

        $countryCode = strtoupper((string) $validated['country_code']);
        $phoneNumber = trim((string) $validated['phone_number']);
        $operatorName = trim((string) ($validated['operator_name'] ?? ''));
        if ($operatorName === '') {
            $operatorName = 'Operator #'.(int) $validated['operator_id'];
        }
        $customIdentifier = trim((string) ($validated['custom_identifier'] ?? ''));
        if ($customIdentifier === '') {
            $customIdentifier = 'NZ-AIR-'.now()->format('YmdHis').'-'.$user->id;
        }

        $displayCurrency = $this->walletFlow->resolveCurrency($user);
        $supportedWalletCodes = $this->supportedWalletCodes($displayCurrency);

        try {
            $providerOperator = $this->reloadlyAirtime->operatorById($countryCode, (int) $validated['operator_id']);
        } catch (\Throwable $exception) {
            throw ValidationException::withMessages([
                'operator_id' => [$exception->getMessage()],
            ]);
        }

        if (! $providerOperator) {
            throw ValidationException::withMessages([
                'operator_id' => ['Selected operator is unavailable for this country.'],
            ]);
        }

        $providerPricing = $this->resolveAirtimeProviderPricing(
            $providerOperator,
            $amount,
            $displayCurrency,
            $supportedWalletCodes,
        );
        $operatorName = trim((string) ($providerOperator['name'] ?? $operatorName));

        try {
            $providerTopup = $this->reloadlyAirtime->createTopup(
                countryCode: $countryCode,
                phoneNumber: $phoneNumber,
                operatorId: (int) $validated['operator_id'],
                amount: (float) $providerPricing['provider_amount'],
                customIdentifier: $customIdentifier,
                useLocalAmount: (bool) $providerPricing['use_local_amount'],
            );
        } catch (\Throwable $exception) {
            throw ValidationException::withMessages([
                'airtime' => [$exception->getMessage()],
            ]);
        }

        $providerStatus = strtoupper((string) ($providerTopup['provider_status'] ?? 'PENDING'));
        $localStatus = $this->mapReloadlyStatusToLocal($providerStatus);
        if ($localStatus === 'failed') {
            $providerMessage = trim((string) ($providerTopup['provider_message'] ?? ''));
            throw ValidationException::withMessages([
                'airtime' => [$providerMessage !== '' ? $providerMessage : 'Airtime top-up failed at provider.'],
            ]);
        }

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'airtime',
            'debit',
            $amount,
            0,
            -$amount,
            $validated['note'] ?? 'Airtime top up',
            [
                'note' => $validated['note'] ?? null,
                'gateway' => 'reloadly',
                'country_code' => $countryCode,
                'phone_number' => $phoneNumber,
                'operator_id' => (int) $validated['operator_id'],
                'operator_name' => $operatorName,
                'custom_identifier' => $customIdentifier,
                'provider_transaction_id' => $providerTopup['provider_transaction_id'] ?? null,
                'provider_status' => $providerStatus,
                'provider_message' => $providerTopup['provider_message'] ?? null,
                'operator_transaction_id' => $providerTopup['operator_transaction_id'] ?? null,
                'wallet_amount' => $amount,
                'wallet_currency' => $displayCurrency,
                'provider_request_amount' => $providerPricing['provider_amount'],
                'provider_request_currency' => $providerPricing['provider_currency'],
                'provider_request_mode' => $providerPricing['pricing_mode'],
                'operator_sender_currency' => $providerPricing['sender_currency'],
                'operator_destination_currency' => $providerPricing['destination_currency'],
                'operator_supports_local_amounts' => $providerPricing['supports_local_amounts'],
                'requested_amount' => $providerTopup['requested_amount'] ?? $amount,
                'requested_currency' => $providerTopup['requested_currency'] ?? $providerPricing['provider_currency'],
                'delivered_amount' => $providerTopup['delivered_amount'] ?? null,
                'delivered_currency' => $providerTopup['delivered_currency'] ?? null,
                'provider_response' => $providerTopup['response'] ?? null,
                'counterparty' => [
                    'type' => 'OPERATOR',
                    'name' => $operatorName,
                    'mobile' => $phoneNumber,
                ],
            ],
            $localStatus,
        );

        $verificationHash = hash('sha256', $tx->tx_ref.'|'.$tx->user_id);
        $txMeta = is_array($tx->meta) ? $tx->meta : [];
        $txMeta['verification_hash'] = $verificationHash;
        $tx->forceFill(['meta' => $txMeta])->save();
        $this->domainSync->sync($tx->fresh());
        $topup = AirtimeTopup::query()
            ->with('transaction')
            ->where('transaction_id', $tx->id)
            ->first();

        $statusCode = $this->normalizeAirtimeStatusCode((string) $tx->status);
        $statusText = $this->normalizeAirtimeStatusText((string) $tx->status);
        $serializedTopup = $topup instanceof AirtimeTopup
            ? $this->serializeAirtimeTopupRecord($topup)
            : $this->serializeAirtimeHistoryRecord($tx);

        return response()->json([
            'wallet' => [
                'bill_payment' => $serializedTopup + [
                    'status' => $statusCode,
                    'status_text' => $statusText,
                ],
                'transaction' => $this->serializeTransaction($tx),
                'new_balance' => $this->walletFlow->displayBalance($wallet->fresh(), $displayCurrency),
                'new_balance_currency' => $displayCurrency,
            ],
            'receipt' => [
                'verification_hash' => $verificationHash,
                'generated_at' => now()->toIso8601String(),
            ],
            'airtime' => [
                'provider' => 'reloadly',
                'provider_status' => $providerStatus,
                'provider_transaction_id' => $providerTopup['provider_transaction_id'] ?? null,
                'operator_transaction_id' => $providerTopup['operator_transaction_id'] ?? null,
                'wallet_amount' => $amount,
                'wallet_currency' => $displayCurrency,
                'requested_amount' => $providerTopup['requested_amount'] ?? $providerPricing['provider_amount'],
                'requested_currency' => $providerTopup['requested_currency'] ?? $providerPricing['provider_currency'],
                'delivered_amount' => $providerTopup['delivered_amount'] ?? null,
                'delivered_currency' => $providerTopup['delivered_currency'] ?? null,
                'provider_request_mode' => $providerPricing['pricing_mode'],
            ],
        ]);
    }

    public function airtimeHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = AirtimeTopup::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereIn('status', match (strtolower(trim((string) $validated['status']))) {
                'completed', 'success', 'succeeded' => ['success'],
                'pending', 'processing', 'initiated' => ['pending'],
                default => ['failed'],
            });
        }
        $rows = $query->paginate($limit);

        $records = collect($rows->items())
            ->map(function (AirtimeTopup $row) use ($request): AirtimeTopup {
                if ($row->transaction instanceof Transaction) {
                    $this->syncAirtimeTransactionIfNeeded($request->user(), $row->transaction);

                    return AirtimeTopup::query()
                        ->with('transaction')
                        ->find($row->id) ?? $row;
                }

                return $row;
            })
            ->map(fn (AirtimeTopup $row): array => $this->serializeAirtimeTopupRecord($row))
            ->values();

        return response()->json([
            'top_ups' => $records,
            'histories' => $records,
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
            'provider' => $this->reloadlyAirtime->isConfigured() ? 'reloadly' : 'fallback',
        ]);
    }

    public function mfsCreate(Request $request): JsonResponse
    {
        $this->mfsLifecycle->processDueTransfersForUser($request->user());
        $walletSummary = $this->walletFlow->summarizeWallets($request->user());
        $catalog = array_values($this->mfsProviderCatalog());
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
            'purposes' => $this->mfsPurposeCatalog(),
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
            'currency' => ['nullable', 'string', 'size:3'],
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
            'currency' => ['nullable', 'string', 'size:3'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $user = $request->user();
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);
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

    public function mfsDetails(Request $request, string $id): JsonResponse
    {
        $this->mfsLifecycle->processDueTransfersForUser($request->user());

        return $this->detailsByType($request, 'mfs', $id, 'mfs');
    }

    /**
     * @return list<string>
     */
    private function mfsPurposeCatalog(): array
    {
        return [
            'Personal',
            'Family Support',
            'Business Payment',
            'Merchant Payment',
            'Salary Support',
            'Emergency Transfer',
            'Bill Payment',
        ];
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function mfsProviderCatalog(): array
    {
        $defaults = [
            'bkash' => [
                'id' => 'bkash',
                'code' => 'BKASH',
                'name' => 'bKash',
                'location' => 'Bangladesh',
                'color' => '#E11D48',
                'icon' => 'phone-portrait-outline',
                'currency' => 'BDT',
                'country_code' => 'BD',
                'field_hint' => 'Use the active bKash wallet number registered to the recipient.',
                'wallet_types' => ['Personal'],
                'service_types' => [
                    ['label' => 'Send', 'fee_bdt' => 8, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 10 minutes'],
                ],
                'quick_amounts' => [200, 500, 1000, 2000, 5000],
            ],
            'nagad' => [
                'id' => 'nagad',
                'code' => 'NAGAD',
                'name' => 'Nagad',
                'location' => 'Bangladesh',
                'color' => '#F97316',
                'icon' => 'wallet-outline',
                'currency' => 'BDT',
                'country_code' => 'BD',
                'field_hint' => 'Enter the Nagad wallet number exactly as it is registered with the recipient.',
                'wallet_types' => ['Personal'],
                'service_types' => [
                    ['label' => 'Send', 'fee_bdt' => 7, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 8 minutes'],
                ],
                'quick_amounts' => [200, 500, 1000, 2500, 5000],
            ],
            'rocket' => [
                'id' => 'rocket',
                'code' => 'ROCKET',
                'name' => 'Rocket',
                'location' => 'Bangladesh',
                'color' => '#7C3AED',
                'icon' => 'rocket-outline',
                'currency' => 'BDT',
                'country_code' => 'BD',
                'field_hint' => 'Use the Rocket wallet number or merchant wallet ID assigned to the recipient.',
                'wallet_types' => ['Personal'],
                'service_types' => [
                    ['label' => 'Send', 'fee_bdt' => 9, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 12 minutes'],
                ],
                'quick_amounts' => [200, 500, 1000, 3000, 5000],
            ],
            'upay' => [
                'id' => 'upay',
                'code' => 'UPAY',
                'name' => 'Upay',
                'location' => 'Bangladesh',
                'color' => '#0EA5E9',
                'icon' => 'cash-outline',
                'currency' => 'BDT',
                'country_code' => 'BD',
                'field_hint' => 'Enter the Upay wallet number that should receive the transfer.',
                'wallet_types' => ['Personal'],
                'service_types' => [
                    ['label' => 'Send', 'fee_bdt' => 7, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 10 minutes'],
                ],
                'quick_amounts' => [200, 500, 1000, 2000, 5000],
            ],
        ];

        $catalog = $this->catalogItems('mfs', 'provider')
            ->map(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $serviceTypes = collect((array) ($meta['service_types'] ?? []))
                    ->map(function ($row): array {
                        $item = is_array($row) ? $row : [];

                        return [
                            'label' => trim((string) ($item['label'] ?? 'Send')),
                            'fee_bdt' => round((float) ($item['fee_bdt'] ?? 0), 2),
                            'min_amount' => round((float) ($item['min_amount'] ?? 1), 2),
                            'max_amount' => round((float) ($item['max_amount'] ?? 25000), 2),
                            'eta' => trim((string) ($item['eta'] ?? 'Processing within 10 minutes')),
                        ];
                    })
                    ->filter(fn (array $row): bool => strtolower($row['label']) === 'send')
                    ->filter(fn (array $row): bool => $row['label'] !== '')
                    ->values()
                    ->all();

                if ($serviceTypes === []) {
                    $serviceTypes = [
                        ['label' => 'Send', 'fee_bdt' => 0.0, 'min_amount' => 50.0, 'max_amount' => 25000.0, 'eta' => 'Processing within 10 minutes'],
                    ];
                }

                return [
                    'id' => strtolower((string) ($item->code ?: ('mfs-'.$item->id))),
                    'code' => strtoupper((string) ($meta['provider_code'] ?? $item->code ?? '')),
                    'name' => (string) $item->title,
                    'location' => (string) ($item->subtitle ?? ($meta['location'] ?? 'Bangladesh')),
                    'color' => (string) ($meta['color'] ?? '#6A38C2'),
                    'icon' => (string) ($meta['icon'] ?? 'phone-portrait-outline'),
                    'currency' => strtoupper((string) ($meta['currency'] ?? 'BDT')),
                    'country_code' => strtoupper((string) ($meta['country_code'] ?? 'BD')),
                    'field_hint' => (string) ($meta['field_hint'] ?? ''),
                    'wallet_types' => ['Personal'],
                    'service_types' => $serviceTypes,
                    'quick_amounts' => collect((array) ($meta['quick_amounts'] ?? []))
                        ->map(fn ($value): float => round((float) $value, 2))
                        ->filter(fn (float $value): bool => $value > 0)
                        ->values()
                        ->all(),
                ];
            })
            ->filter(fn (array $row): bool => $row['id'] !== '' && $row['name'] !== '')
            ->keyBy('id');

        foreach ($defaults as $key => $item) {
            if (! $catalog->has($key)) {
                $catalog->put($key, $item);
            }
        }

        return $catalog->all();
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
        $providers = $this->mfsProviderCatalog();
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
        if ($purpose === '' || ! in_array($purpose, $this->mfsPurposeCatalog(), true)) {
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

    public function microfinanceCreate(Request $request): JsonResponse
    {
        $this->microfinanceLifecycle->processDuePaymentsForUser($request->user());
        $walletSummary = $this->walletFlow->summarizeWallets($request->user());
        $catalog = array_values($this->microfinanceProviderCatalog());
        $recentProfiles = MicrofinancePayment::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->limit(20)
            ->get()
            ->map(fn (MicrofinancePayment $row): array => $this->serializeMicrofinancePaymentRecord($row))
            ->filter(function (array $item): bool {
                $provider = trim((string) ($item['provider_name'] ?? data_get($item, 'meta.provider_name') ?? data_get($item, 'meta.provider') ?? ''));
                $memberId = trim((string) ($item['member_id'] ?? data_get($item, 'meta.member_id') ?? ''));

                return $provider !== '' && $memberId !== '';
            })
            ->map(function (array $item): array {
                return [
                    'reference' => $item['reference'] ?? null,
                    'provider_id' => (string) ($item['provider_id'] ?? data_get($item, 'meta.provider_id') ?? ''),
                    'provider_name' => (string) ($item['provider_name'] ?? data_get($item, 'meta.provider_name') ?? data_get($item, 'meta.provider') ?? ''),
                    'member_id' => (string) ($item['member_id'] ?? data_get($item, 'meta.member_id') ?? ''),
                    'member_name' => (string) ($item['member_name'] ?? data_get($item, 'meta.member_name') ?? ''),
                    'mobile_number' => (string) ($item['mobile_number'] ?? data_get($item, 'meta.mobile_number') ?? ''),
                    'branch_name' => (string) ($item['branch_name'] ?? data_get($item, 'meta.branch_name') ?? ''),
                    'payment_type' => (string) ($item['payment_type'] ?? data_get($item, 'meta.payment_type') ?? ''),
                    'payout_amount' => (float) ($item['payout_amount'] ?? 0),
                    'payout_currency' => (string) ($item['payout_currency'] ?? 'BDT'),
                    'created_at_diff' => $item['created_at_diff'] ?? null,
                ];
            })
            ->unique(fn (array $item): string => strtolower(implode('|', [
                $item['provider_id'] ?: $item['provider_name'],
                $item['member_id'],
                $item['mobile_number'],
                $item['payment_type'],
            ])))
            ->values()
            ->take(8)
            ->all();

        return response()->json([
            'providers' => $catalog,
            'recent_profiles' => $recentProfiles,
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

    public function microfinancePreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'provider_id' => ['nullable', 'string', 'max:120'],
            'provider_name' => ['nullable', 'string', 'max:160'],
            'payment_type' => ['required', 'string', 'max:80'],
            'member_id' => ['required', 'string', 'max:120'],
            'member_name' => ['required', 'string', 'max:120'],
            'mobile_number' => ['required', 'string', 'max:40'],
            'national_id' => ['nullable', 'string', 'max:40'],
            'branch_name' => ['nullable', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $quote = $this->buildMicrofinanceQuote($request->user(), $validated, true);

        return response()->json([
            'provider' => $quote['provider'],
            'member' => $quote['member'],
            'quote' => $quote['quote'],
        ]);
    }

    public function microfinanceStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'provider_id' => ['nullable', 'string', 'max:120'],
            'provider_name' => ['nullable', 'string', 'max:160'],
            'payment_type' => ['required', 'string', 'max:80'],
            'member_id' => ['required', 'string', 'max:120'],
            'member_name' => ['required', 'string', 'max:120'],
            'mobile_number' => ['required', 'string', 'max:40'],
            'national_id' => ['nullable', 'string', 'max:40'],
            'branch_name' => ['nullable', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $user = $request->user();
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);
        $quote = $this->buildMicrofinanceQuote($user, $validated, true);
        $wallet = $quote['wallet_model'];
        $provider = $quote['provider'];
        $member = $quote['member'];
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
                'description' => 'Your microfinance payment request was submitted successfully.',
                'at' => $submittedAt->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'member_validation',
                'label' => 'Member Validation',
                'description' => 'NyZen is validating the member profile and repayment reference.',
                'at' => null,
                'state' => 'active',
            ],
            [
                'code' => 'branch_processing',
                'label' => 'Branch Processing',
                'description' => 'The selected microfinance institution will process the request through its branch operations team.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The microfinance institution confirms the payment as settled.',
                'at' => null,
                'state' => 'todo',
            ],
        ];
        $manualStatusSchedule = [
            'submitted_at' => $submittedAt->toIso8601String(),
            'member_validation_at' => $submittedAt->copy()->addMinutes(2)->toIso8601String(),
            'branch_processing_at' => $submittedAt->copy()->addMinutes(15)->toIso8601String(),
            'completed_at' => $submittedAt->copy()->addMinutes(45)->toIso8601String(),
        ];

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'microfinance',
            'debit',
            $sourceAmount,
            $sourceFee,
            -$totalDebit,
            $validated['note'] ?? 'Microfinance payment submitted',
            [
                'provider' => $provider['name'],
                'provider_id' => $provider['id'],
                'provider_name' => $provider['name'],
                'provider_code' => $provider['code'] ?? null,
                'provider_location' => $provider['location'] ?? null,
                'member_id' => $member['member_id'],
                'member_name' => $member['member_name'],
                'mobile_number' => $member['mobile_number'],
                'masked_mobile_number' => $this->maskMicrofinanceValue($member['mobile_number'], 4),
                'national_id' => $member['national_id'],
                'masked_national_id' => $member['national_id'] ? $this->maskMicrofinanceValue((string) $member['national_id'], 4) : null,
                'branch_name' => $member['branch_name'],
                'payment_type' => $member['payment_type'],
                'payment_type_label' => $member['payment_type'],
                'member_reference_label' => $provider['account_label'] ?? 'Member ID',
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
                'settlement_eta' => (string) ($quote['quote']['settlement_eta'] ?? 'Processing within 45 minutes'),
                'timeline' => $timeline,
                'processing_model' => 'manual_branch_processing',
                'manual_status_schedule' => $manualStatusSchedule,
                'last_status_code' => 'pending_review',
                'last_status_update_at' => $submittedAt->toIso8601String(),
                'last_status_note' => 'Awaiting member validation.',
                'counterparty' => [
                    'type' => 'MICROFINANCE',
                    'name' => $provider['name'],
                ],
                'note' => $validated['note'] ?? null,
            ],
            'pending_review',
        );
        $microfinancePayment = MicrofinancePayment::query()
            ->with('transaction')
            ->where('transaction_id', $tx->id)
            ->first();
        $displayBalance = (float) $this->walletFlow->displayBalance($wallet->fresh(), $sourceCurrency);

        return response()->json([
            'micro_finance' => $microfinancePayment instanceof MicrofinancePayment
                ? $this->serializeMicrofinancePaymentRecord($microfinancePayment)
                : [
                    'micro_finance_id' => 'microfinance-'.$tx->id,
                    'amount' => $payoutAmount,
                    'wallet_debit_amount' => $totalDebit,
                    'wallet_debit_currency' => $sourceCurrency,
                    'charge' => $sourceFee,
                    'status' => 'PENDING_REVIEW',
                    'status_text' => 'Pending Review',
                    'created_at' => optional($tx->created_at)?->toIso8601String(),
                    'provider' => $provider['name'],
                    'member_id' => $member['member_id'],
                    'member_name' => $member['member_name'],
                    'payment_type' => $member['payment_type'],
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

    public function microfinanceHistory(Request $request): JsonResponse
    {
        $this->microfinanceLifecycle->processDuePaymentsForUser($request->user());

        return $this->historyByType($request, 'microfinance', 'micro_finances');
    }

    public function microfinanceDetails(Request $request, string $id): JsonResponse
    {
        $this->microfinanceLifecycle->processDuePaymentsForUser($request->user());

        return $this->detailsByType($request, 'microfinance', $id, 'micro_finance');
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function microfinanceProviderCatalog(): array
    {
        $defaults = [
            'brac-mf' => [
                'id' => 'brac-mf',
                'code' => 'BRAC_MF',
                'name' => 'BRAC Microfinance',
                'location' => 'Bangladesh',
                'color' => '#16A34A',
                'account_label' => 'Member ID',
                'account_placeholder' => 'Enter BRAC member ID',
                'mobile_label' => 'Registered Mobile Number',
                'branch_label' => 'Branch / Area Office',
                'field_hint' => 'Use the active BRAC member ID linked to the borrower profile.',
                'min_amount' => 100,
                'max_amount' => 50000,
                'fee_bdt' => 15,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 45 minutes',
                'payment_types' => ['Loan Installment', 'Savings Deposit', 'Insurance Premium'],
                'quick_amounts' => [500, 1000, 2000, 5000],
            ],
            'asa' => [
                'id' => 'asa',
                'code' => 'ASA',
                'name' => 'ASA Bangladesh',
                'location' => 'Bangladesh',
                'color' => '#2563EB',
                'account_label' => 'Borrower ID',
                'account_placeholder' => 'Enter ASA borrower ID',
                'mobile_label' => 'Registered Mobile Number',
                'branch_label' => 'Branch Name',
                'field_hint' => 'Use the borrower ID printed on the ASA loan collection slip.',
                'min_amount' => 100,
                'max_amount' => 60000,
                'fee_bdt' => 12,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 45 minutes',
                'payment_types' => ['Loan Installment', 'Savings Deposit'],
                'quick_amounts' => [500, 1200, 2500, 5000],
            ],
            'buro-bangladesh' => [
                'id' => 'buro-bangladesh',
                'code' => 'BURO_BD',
                'name' => 'BURO Bangladesh',
                'location' => 'Bangladesh',
                'color' => '#7C3AED',
                'account_label' => 'Client ID',
                'account_placeholder' => 'Enter BURO client ID',
                'mobile_label' => 'Registered Mobile Number',
                'branch_label' => 'Unit / Branch',
                'field_hint' => 'Enter the client ID used by BURO branch collection operations.',
                'min_amount' => 100,
                'max_amount' => 50000,
                'fee_bdt' => 15,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 60 minutes',
                'payment_types' => ['Loan Installment', 'Savings Deposit', 'DPS Deposit'],
                'quick_amounts' => [500, 1500, 3000, 6000],
            ],
            'tmss' => [
                'id' => 'tmss',
                'code' => 'TMSS',
                'name' => 'TMSS Microfinance',
                'location' => 'Bangladesh',
                'color' => '#F97316',
                'account_label' => 'Member ID',
                'account_placeholder' => 'Enter TMSS member ID',
                'mobile_label' => 'Registered Mobile Number',
                'branch_label' => 'Branch / Center',
                'field_hint' => 'Use the member ID associated with the TMSS collection center.',
                'min_amount' => 100,
                'max_amount' => 50000,
                'fee_bdt' => 18,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 60 minutes',
                'payment_types' => ['Loan Installment', 'Savings Deposit', 'Membership Fee'],
                'quick_amounts' => [500, 1000, 2500, 4000],
            ],
            'jcf' => [
                'id' => 'jcf',
                'code' => 'JCF',
                'name' => 'Jagorani Chakra Foundation',
                'location' => 'Bangladesh',
                'color' => '#DC2626',
                'account_label' => 'Client ID',
                'account_placeholder' => 'Enter JCF client ID',
                'mobile_label' => 'Registered Mobile Number',
                'branch_label' => 'Project Office',
                'field_hint' => 'Enter the active JCF client ID exactly as registered with the field office.',
                'min_amount' => 100,
                'max_amount' => 40000,
                'fee_bdt' => 12,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 60 minutes',
                'payment_types' => ['Loan Installment', 'Savings Deposit'],
                'quick_amounts' => [500, 1000, 2000, 4000],
            ],
            'grameen' => [
                'id' => 'grameen',
                'code' => 'GRAMEEN',
                'name' => 'Grameen Finance Services',
                'location' => 'Bangladesh',
                'color' => '#0891B2',
                'account_label' => 'Borrower ID',
                'account_placeholder' => 'Enter borrower ID',
                'mobile_label' => 'Registered Mobile Number',
                'branch_label' => 'Branch / Center',
                'field_hint' => 'Enter the borrower identifier used for weekly collection settlement.',
                'min_amount' => 100,
                'max_amount' => 40000,
                'fee_bdt' => 10,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 45 minutes',
                'payment_types' => ['Loan Installment', 'Savings Deposit'],
                'quick_amounts' => [500, 800, 1500, 3000],
            ],
        ];

        $catalog = $this->catalogItems('microfinance', 'provider')
            ->reduce(function (array $carry, ServiceCatalogItem $item) use ($defaults): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $id = strtolower((string) ($item->code ?: ('microfinance-'.$item->id)));
                $base = $defaults[$id] ?? [
                    'id' => $id,
                    'code' => strtoupper((string) ($item->code ?: $id)),
                    'name' => $item->title,
                    'location' => $item->subtitle ?: 'Bangladesh',
                    'color' => '#14B8A6',
                    'account_label' => 'Member ID',
                    'account_placeholder' => 'Enter member ID',
                    'mobile_label' => 'Registered Mobile Number',
                    'branch_label' => 'Branch Name',
                    'field_hint' => 'Use the member profile registered with the provider.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'payment_types' => ['Loan Installment'],
                    'quick_amounts' => [500, 1000, 2000, 5000],
                ];

                $carry[$id] = array_merge($base, [
                    'id' => $id,
                    'code' => strtoupper((string) ($item->code ?: $base['code'])),
                    'name' => (string) ($meta['name'] ?? $item->title ?? $base['name']),
                    'location' => (string) ($meta['location'] ?? $item->subtitle ?? $base['location']),
                    'color' => (string) ($meta['color'] ?? $base['color']),
                    'account_label' => (string) ($meta['account_label'] ?? $base['account_label']),
                    'account_placeholder' => (string) ($meta['account_placeholder'] ?? $base['account_placeholder']),
                    'mobile_label' => (string) ($meta['mobile_label'] ?? $base['mobile_label']),
                    'branch_label' => (string) ($meta['branch_label'] ?? $base['branch_label']),
                    'field_hint' => (string) ($meta['field_hint'] ?? $base['field_hint']),
                    'min_amount' => (float) ($meta['min_amount'] ?? $base['min_amount']),
                    'max_amount' => (float) ($meta['max_amount'] ?? $base['max_amount']),
                    'fee_bdt' => (float) ($meta['fee_bdt'] ?? $base['fee_bdt']),
                    'currency' => strtoupper((string) ($meta['currency'] ?? $base['currency'])),
                    'country_code' => strtoupper((string) ($meta['country_code'] ?? $base['country_code'])),
                    'settlement_eta' => (string) ($meta['settlement_eta'] ?? $base['settlement_eta']),
                    'payment_types' => array_values(array_filter(array_map(
                        static fn ($value) => trim((string) $value),
                        (array) ($meta['payment_types'] ?? $base['payment_types']),
                    ))),
                    'quick_amounts' => array_values(array_map(
                        static fn ($value) => round((float) $value, 2),
                        (array) ($meta['quick_amounts'] ?? $base['quick_amounts']),
                    )),
                ]);

                return $carry;
            }, $defaults);

        return collect($catalog)
            ->sortBy('name')
            ->mapWithKeys(fn (array $item): array => [$item['id'] => $item])
            ->all();
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function buildMicrofinanceQuote(User $user, array $validated, bool $enforceBalance = true): array
    {
        $sourceCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2);
        $providers = $this->microfinanceProviderCatalog();
        $providerId = strtolower(trim((string) ($validated['provider_id'] ?? '')));
        $providerName = strtolower(trim((string) ($validated['provider_name'] ?? '')));
        $provider = $providers[$providerId] ?? collect($providers)->first(function (array $item) use ($providerId, $providerName): bool {
            return strtolower((string) ($item['id'] ?? '')) === $providerId
                || strtolower((string) ($item['code'] ?? '')) === $providerId
                || strtolower((string) ($item['name'] ?? '')) === $providerName;
        });

        if (! is_array($provider)) {
            throw ValidationException::withMessages([
                'provider_id' => ['The selected microfinance institution is unavailable.'],
            ]);
        }

        $paymentType = trim((string) ($validated['payment_type'] ?? ''));
        $paymentTypes = array_values(array_map(
            static fn ($value) => trim((string) $value),
            (array) ($provider['payment_types'] ?? []),
        ));
        if ($paymentType === '' || ($paymentTypes !== [] && ! in_array($paymentType, $paymentTypes, true))) {
            throw ValidationException::withMessages([
                'payment_type' => ['The selected payment type is unavailable for this institution.'],
            ]);
        }

        $memberId = trim((string) ($validated['member_id'] ?? ''));
        $memberName = trim((string) ($validated['member_name'] ?? ''));
        $mobileNumber = trim((string) ($validated['mobile_number'] ?? ''));
        $branchName = trim((string) ($validated['branch_name'] ?? ''));

        if ($memberId === '') {
            throw ValidationException::withMessages([
                'member_id' => ['Member ID is required.'],
            ]);
        }
        if ($memberName === '') {
            throw ValidationException::withMessages([
                'member_name' => ['Member name is required.'],
            ]);
        }
        if ($mobileNumber === '') {
            throw ValidationException::withMessages([
                'mobile_number' => ['Registered mobile number is required.'],
            ]);
        }

        $payoutCurrency = strtoupper((string) ($provider['currency'] ?? 'BDT'));
        $payoutAmount = round((float) ($validated['amount'] ?? 0), 2);
        $minAmount = round((float) ($provider['min_amount'] ?? 0), 2);
        $maxAmount = round((float) ($provider['max_amount'] ?? 0), 2);
        if ($payoutAmount < $minAmount || ($maxAmount > 0 && $payoutAmount > $maxAmount)) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Amount must stay between %s and %s %s for this microfinance institution.',
                        number_format($minAmount, 2),
                        number_format($maxAmount, 2),
                        $payoutCurrency,
                    ),
                ],
            ]);
        }

        $feeBdt = round((float) ($provider['fee_bdt'] ?? 0), 2);
        $sourceAmount = round($this->walletFlow->convertAmount($payoutAmount, $payoutCurrency, $sourceCurrency), 2);
        $sourceFee = round($this->walletFlow->convertAmount($feeBdt, $payoutCurrency, $sourceCurrency), 2);
        $totalDebit = round($sourceAmount + $sourceFee, 2);
        $postTransferBalance = round($availableBalance - $totalDebit, 2);
        $fxRate = round($this->walletFlow->convertAmount(1, $sourceCurrency, $payoutCurrency), 8);

        if ($enforceBalance && $postTransferBalance < 0) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. The institution will receive %s %s, but total wallet debit will be %s %s. Your available balance is %s %s.',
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

        return [
            'provider' => $provider,
            'member' => [
                'member_id' => $memberId,
                'member_name' => $memberName,
                'mobile_number' => $mobileNumber,
                'national_id' => trim((string) ($validated['national_id'] ?? '')) ?: null,
                'branch_name' => $branchName !== '' ? $branchName : null,
                'payment_type' => $paymentType,
            ],
            'quote' => [
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'total_debit' => $totalDebit,
                'payout_currency' => $payoutCurrency,
                'payout_amount' => $payoutAmount,
                'recipient_gets' => $payoutAmount,
                'fee_bdt' => $feeBdt,
                'fx_rate' => $fxRate,
                'fx_label' => sprintf('1 %s = %.4f %s', strtoupper($sourceCurrency), $fxRate, $payoutCurrency),
                'settlement_eta' => (string) ($provider['settlement_eta'] ?? 'Processing within 45 minutes'),
                'available_balance' => $availableBalance,
                'post_transfer_balance' => $postTransferBalance,
                'payment_type' => $paymentType,
                'processing_model' => 'manual_branch_processing',
            ],
            'wallet_model' => $wallet,
        ];
    }

    private function maskMicrofinanceValue(string $value, int $visible = 4): string
    {
        $raw = trim($value);
        if ($raw === '') {
            return '';
        }

        return Str::mask($raw, '•', 0, max(0, strlen($raw) - $visible));
    }

    public function educationCreate(): JsonResponse
    {
        $walletSummary = $this->walletFlow->summarizeWallets(request()->user());
        $catalog = array_values($this->educationInstitutionCatalog());
        $recentPayments = EducationFeePayment::query()
            ->with('transaction')
            ->where('user_id', request()->user()->id)
            ->latest('id')
            ->limit(20)
            ->get()
            ->map(fn (EducationFeePayment $row): array => $this->serializeEducationFeePaymentRecord($row))
            ->filter(fn (array $item): bool => ! empty($item['institution']) && ! empty($item['student_id']))
            ->unique(fn (array $item): string => strtolower(($item['institution'] ?? '').'|'.($item['student_id'] ?? '').'|'.($item['fee_type'] ?? '')))
            ->values()
            ->take(8)
            ->all();

        return response()->json([
            'institutions' => $catalog,
            'recent_payments' => $recentPayments,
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

    public function educationPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'institution_id' => ['nullable', 'string', 'max:120'],
            'institution_name' => ['nullable', 'string', 'max:160'],
            'fee_type' => ['required', 'string', 'max:80'],
            'student_id' => ['required', 'string', 'max:120'],
            'student_name' => ['nullable', 'string', 'max:120'],
            'program' => ['nullable', 'string', 'max:120'],
            'academic_session' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $quote = $this->buildEducationQuote($request->user(), $validated, true);

        return response()->json([
            'institution' => $quote['institution'],
            'student' => $quote['student'],
            'quote' => $quote['quote'],
        ]);
    }

    public function educationStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'institution_id' => ['nullable', 'string', 'max:120'],
            'institution_name' => ['nullable', 'string', 'max:160'],
            'fee_type' => ['required', 'string', 'max:80'],
            'student_id' => ['required', 'string', 'max:120'],
            'student_name' => ['nullable', 'string', 'max:120'],
            'program' => ['nullable', 'string', 'max:120'],
            'academic_session' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:1'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $user = $request->user();
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);
        $quote = $this->buildEducationQuote($user, $validated, true);
        $wallet = $quote['wallet_model'];
        $institution = $quote['institution'];
        $sourceCurrency = (string) ($quote['quote']['source_currency'] ?? $wallet->currency);
        $sourceAmount = round((float) ($quote['quote']['source_amount'] ?? 0), 2);
        $sourceFee = round((float) ($quote['quote']['source_fee'] ?? 0), 2);
        $totalDebit = round((float) ($quote['quote']['total_debit'] ?? 0), 2);
        $educationAmount = round((float) ($quote['quote']['payout_amount'] ?? 0), 2);
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your education fee request was submitted successfully.',
                'at' => now()->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'student_validation',
                'label' => 'Student Validation',
                'description' => 'NyZen is validating the student reference and institution details.',
                'at' => null,
                'state' => 'active',
            ],
            [
                'code' => 'finance_processing',
                'label' => 'Finance Processing',
                'description' => 'The institution finance desk will receive the payment request for manual processing.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The institution confirms the education fee as settled.',
                'at' => null,
                'state' => 'todo',
            ],
        ];

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'education_fee',
            'debit',
            $sourceAmount,
            $sourceFee,
            -$totalDebit,
            $validated['note'] ?? 'Education fee submitted',
            [
                'institution' => $institution['name'],
                'institution_id' => $institution['id'],
                'institution_code' => $institution['code'] ?? null,
                'institution_location' => $institution['location'] ?? null,
                'fee_type' => $validated['fee_type'],
                'student_id' => $validated['student_id'],
                'student_name' => $validated['student_name'] ?? null,
                'program' => $validated['program'] ?? null,
                'academic_session' => $validated['academic_session'] ?? null,
                'student_reference_label' => $institution['account_label'] ?? 'Student ID',
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'source_total_debit' => $totalDebit,
                'payout_currency' => 'BDT',
                'payout_amount' => $educationAmount,
                'recipient_gets' => $educationAmount,
                'fx_rate' => (float) ($quote['quote']['fx_rate'] ?? 1),
                'fx_label' => (string) ($quote['quote']['fx_label'] ?? ''),
                'settlement_eta' => (string) ($quote['quote']['settlement_eta'] ?? 'Processing within 2 hours'),
                'timeline' => $timeline,
                'counterparty' => [
                    'type' => 'EDUCATION',
                    'name' => $institution['name'],
                ],
                'note' => $validated['note'] ?? null,
            ],
            'processing',
        );
        $educationPayment = EducationFeePayment::query()
            ->with('transaction')
            ->where('transaction_id', $tx->id)
            ->first();
        $displayBalance = (float) $this->walletFlow->displayBalance($wallet->fresh(), $sourceCurrency);

        return response()->json([
            'education_fee' => $educationPayment instanceof EducationFeePayment
                ? $this->serializeEducationFeePaymentRecord($educationPayment)
                : [
                    'education_fee_id' => 'education-'.$tx->id,
                    'amount' => $educationAmount,
                    'fee_amount' => $educationAmount,
                    'fee_currency' => 'BDT',
                    'wallet_debit_amount' => $totalDebit,
                    'wallet_debit_currency' => $sourceCurrency,
                    'charge' => $sourceFee,
                    'status' => 'PROCESSING',
                    'status_text' => 'Processing',
                    'created_at' => optional($tx->created_at)?->toIso8601String(),
                    'institution' => $institution['name'],
                    'student_id' => $validated['student_id'],
                    'fee_type' => $validated['fee_type'],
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

    public function educationHistory(Request $request): JsonResponse
    {
        return $this->historyByType($request, 'education_fee', 'education_fees');
    }

    public function educationDetails(Request $request, string $id): JsonResponse
    {
        return $this->detailsByType($request, 'education_fee', $id, 'education_fee');
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function educationInstitutionCatalog(): array
    {
        $defaults = [
            'du' => [
                'id' => 'du',
                'code' => 'DU',
                'name' => 'University of Dhaka',
                'location' => 'Dhaka',
                'color' => '#1D4ED8',
                'account_label' => 'Student ID',
                'account_placeholder' => 'Enter University of Dhaka student ID',
                'field_hint' => 'Use the official student ID issued by the institution.',
                'min_amount' => 500,
                'max_amount' => 150000,
                'fee_bdt' => 15,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Semester Fee', 'Hall Fee', 'Exam Fee'],
            ],
            'buet' => [
                'id' => 'buet',
                'code' => 'BUET',
                'name' => 'Bangladesh University of Engineering and Technology',
                'location' => 'Dhaka',
                'color' => '#0F766E',
                'account_label' => 'Student Roll',
                'account_placeholder' => 'Enter BUET student roll',
                'field_hint' => 'Enter the roll number used by the university finance office.',
                'min_amount' => 500,
                'max_amount' => 200000,
                'fee_bdt' => 20,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Term Fee', 'Hall Fee', 'Lab Fee'],
            ],
            'nsu' => [
                'id' => 'nsu',
                'code' => 'NSU',
                'name' => 'North South University',
                'location' => 'Dhaka',
                'color' => '#7C3AED',
                'account_label' => 'Student ID',
                'account_placeholder' => 'Enter NSU student ID',
                'field_hint' => 'Use the active NSU student ID for finance verification.',
                'min_amount' => 500,
                'max_amount' => 250000,
                'fee_bdt' => 20,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Admission', 'Lab Fee', 'Semester Fee'],
            ],
            'bracu' => [
                'id' => 'bracu',
                'code' => 'BRACU',
                'name' => 'BRAC University',
                'location' => 'Dhaka',
                'color' => '#F97316',
                'account_label' => 'Student ID',
                'account_placeholder' => 'Enter BRAC University student ID',
                'field_hint' => 'Enter the student ID exactly as shown in the student portal.',
                'min_amount' => 500,
                'max_amount' => 250000,
                'fee_bdt' => 20,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Admission', 'Library Fee', 'Semester Fee'],
            ],
            'ndc' => [
                'id' => 'ndc',
                'code' => 'NDC',
                'name' => 'Notre Dame College',
                'location' => 'Dhaka',
                'color' => '#DC2626',
                'account_label' => 'Student Roll',
                'account_placeholder' => 'Enter Notre Dame College roll number',
                'field_hint' => 'Use the student roll number assigned by the college office.',
                'min_amount' => 300,
                'max_amount' => 100000,
                'fee_bdt' => 10,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => false,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Admission', 'Exam Fee', 'Session Fee'],
            ],
            'cu' => [
                'id' => 'cu',
                'code' => 'CU',
                'name' => 'University of Chittagong',
                'location' => 'Chattogram',
                'color' => '#0891B2',
                'account_label' => 'Student ID',
                'account_placeholder' => 'Enter University of Chittagong student ID',
                'field_hint' => 'Use your registered student ID for education fee processing.',
                'min_amount' => 400,
                'max_amount' => 150000,
                'fee_bdt' => 15,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Hall Fee', 'Semester Fee', 'Exam Fee'],
            ],
        ];

        return $this->catalogItems('education', 'institution')
            ->reduce(function (array $carry, ServiceCatalogItem $item) use ($defaults): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $key = strtolower((string) ($item->code ?: ('edu-'.$item->id)));
                $metaCountry = strtoupper((string) ($meta['country_code'] ?? ''));
                if (! isset($defaults[$key]) && $metaCountry !== 'BD') {
                    return $carry;
                }
                $base = $defaults[$key] ?? [
                    'id' => $key,
                    'code' => strtoupper($key),
                    'name' => $item->title,
                    'location' => $item->subtitle ?: 'Bangladesh',
                    'color' => '#14B8A6',
                    'account_label' => 'Student ID',
                    'account_placeholder' => 'Enter student ID',
                    'field_hint' => 'Use the student reference issued by the institution.',
                    'min_amount' => 100,
                    'max_amount' => 150000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 2 hours',
                    'supports_student_name' => true,
                    'supports_program' => true,
                    'supports_academic_session' => true,
                    'fee_types' => ['Tuition'],
                ];

                $carry[$base['id']] = array_merge($base, [
                    'name' => $item->title ?: $base['name'],
                    'location' => $item->subtitle ?: $base['location'],
                    'color' => (string) ($meta['color'] ?? $base['color']),
                    'account_label' => (string) ($meta['account_label'] ?? $base['account_label']),
                    'account_placeholder' => (string) ($meta['account_placeholder'] ?? $base['account_placeholder']),
                    'field_hint' => (string) ($meta['field_hint'] ?? $base['field_hint']),
                    'min_amount' => (float) ($meta['min_amount'] ?? $base['min_amount']),
                    'max_amount' => (float) ($meta['max_amount'] ?? $base['max_amount']),
                    'fee_bdt' => (float) ($meta['fee_bdt'] ?? $base['fee_bdt']),
                    'currency' => strtoupper((string) ($meta['currency'] ?? $base['currency'])),
                    'country_code' => strtoupper((string) ($meta['country_code'] ?? $base['country_code'])),
                    'settlement_eta' => (string) ($meta['settlement_eta'] ?? $base['settlement_eta']),
                    'supports_student_name' => (bool) ($meta['supports_student_name'] ?? $base['supports_student_name']),
                    'supports_program' => (bool) ($meta['supports_program'] ?? $base['supports_program']),
                    'supports_academic_session' => (bool) ($meta['supports_academic_session'] ?? $base['supports_academic_session']),
                    'fee_types' => array_values(array_filter((array) ($meta['fee_types'] ?? $base['fee_types']))),
                ]);

                return $carry;
            }, $defaults);
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function buildEducationQuote(User $user, array $validated, bool $enforceBalance = true): array
    {
        $institutions = $this->educationInstitutionCatalog();
        $institutionId = strtolower(trim((string) ($validated['institution_id'] ?? '')));
        $institutionName = trim((string) ($validated['institution_name'] ?? ''));

        $institution = $institutionId !== '' && isset($institutions[$institutionId])
            ? $institutions[$institutionId]
            : collect($institutions)->first(function (array $row) use ($institutionName): bool {
                return strtolower(trim((string) $row['name'])) === strtolower($institutionName);
            });

        if (! is_array($institution)) {
            throw ValidationException::withMessages([
                'institution' => ['Select a valid Bangladesh institution.'],
            ]);
        }

        $feeType = trim((string) ($validated['fee_type'] ?? ''));
        $allowedFeeTypes = array_map('strtolower', array_map('trim', (array) ($institution['fee_types'] ?? [])));
        if ($feeType === '' || ($allowedFeeTypes !== [] && ! in_array(strtolower($feeType), $allowedFeeTypes, true))) {
            throw ValidationException::withMessages([
                'fee_type' => ['Select a valid education fee type.'],
            ]);
        }

        $walletCurrency = $this->walletFlow->resolveCurrency($user, isset($validated['currency']) ? (string) $validated['currency'] : null);
        $wallet = $this->walletFlow->walletFor($user, $walletCurrency);
        $payoutAmount = round((float) ($validated['amount'] ?? 0), 2);
        $minAmount = round((float) ($institution['min_amount'] ?? 0), 2);
        $maxAmount = round((float) ($institution['max_amount'] ?? 0), 2);
        if ($payoutAmount <= 0 || $payoutAmount < $minAmount) {
            throw ValidationException::withMessages([
                'amount' => ['Minimum education fee amount is '.number_format($minAmount, 2).' BDT.'],
            ]);
        }
        if ($maxAmount > 0 && $payoutAmount > $maxAmount) {
            throw ValidationException::withMessages([
                'amount' => ['Maximum education fee amount is '.number_format($maxAmount, 2).' BDT.'],
            ]);
        }

        $sourceAmount = round($this->walletFlow->convertAmount($payoutAmount, 'BDT', $walletCurrency), 2);
        $sourceFee = round($this->walletFlow->convertAmount((float) ($institution['fee_bdt'] ?? 0), 'BDT', $walletCurrency), 2);
        $totalDebit = round($sourceAmount + $sourceFee, 2);
        $availableBalance = round((float) $this->walletFlow->displayBalance($wallet, $walletCurrency), 2);
        if ($enforceBalance && $availableBalance + 0.00001 < $totalDebit) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. You need %.2f %s to cover this education payment. Your available balance is %.2f %s.',
                        $totalDebit,
                        $walletCurrency,
                        $availableBalance,
                        $walletCurrency,
                    ),
                ],
            ]);
        }

        $fxRate = round($this->walletFlow->convertAmount(1, $walletCurrency, 'BDT'), 6);

        return [
            'institution' => $institution,
            'student' => [
                'reference_label' => $institution['account_label'] ?? 'Student ID',
                'student_id' => trim((string) ($validated['student_id'] ?? '')),
                'student_name' => trim((string) ($validated['student_name'] ?? '')) ?: null,
                'program' => trim((string) ($validated['program'] ?? '')) ?: null,
                'academic_session' => trim((string) ($validated['academic_session'] ?? '')) ?: null,
                'fee_type' => $feeType,
            ],
            'wallet_model' => $wallet,
            'quote' => [
                'payout_currency' => 'BDT',
                'payout_amount' => $payoutAmount,
                'recipient_gets' => $payoutAmount,
                'source_currency' => $walletCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'total_debit' => $totalDebit,
                'available_balance' => $availableBalance,
                'post_transfer_balance' => round($availableBalance - $totalDebit, 2),
                'fx_rate' => $fxRate,
                'fx_label' => sprintf('1 %s = %.2f BDT', $walletCurrency, $fxRate),
                'settlement_eta' => (string) ($institution['settlement_eta'] ?? 'Processing within 2 hours'),
            ],
        ];
    }

    public function donationCreate(): JsonResponse
    {
        /** @var User $user */
        $user = request()->user();
        $walletSummary = $this->walletFlow->summarizeWallets($user);
        $activeCurrency = strtoupper((string) ($walletSummary['active_currency'] ?? $this->walletFlow->resolveCurrency($user)));
        $campaignCatalog = $this->donationCampaignCatalog();

        $allDonationRows = DonationPayment::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->get();
        $recentDonations = DonationPayment::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->latest('id')
            ->limit(8)
            ->get();

        return response()->json([
            'campaigns' => collect($campaignCatalog)
                ->map(fn (array $campaign): array => $this->serializeDonationCampaign($campaign, $activeCurrency))
                ->values(),
            'causes' => $this->donationCauseCatalog($campaignCatalog),
            'recent_donations' => $recentDonations
                ->map(fn (DonationPayment $row): array => $this->serializeDonationPaymentRecord($row))
                ->values(),
            'source' => [
                'wallet' => $walletSummary['wallet'],
                'wallets' => $walletSummary['wallets'],
                'supported_currencies' => $walletSummary['supported_currencies'],
                'active_currency' => $walletSummary['active_currency'],
            ],
            'summary' => [
                'total_donated' => round($allDonationRows->reduce(function (float $carry, DonationPayment $row) use ($activeCurrency): float {
                    $sourceAmount = round((float) ($row->source_total_debit ?? $row->source_amount ?? 0), 2);
                    $sourceCurrency = strtoupper((string) ($row->source_currency ?: 'USD'));

                    return $carry + $this->walletFlow->convertAmount($sourceAmount, $sourceCurrency, $activeCurrency);
                }, 0.0), 2),
                'total_donated_currency' => $activeCurrency,
                'campaigns_supported' => $allDonationRows
                    ->map(fn (DonationPayment $row): string => strtolower((string) ($row->campaign_id ?? '')))
                    ->filter()
                    ->unique()
                    ->count(),
                'donations_count' => $allDonationRows->count(),
            ],
            'default_donor' => [
                'name' => trim((string) ($user->name ?? $user->first_name ?? '')),
                'email' => trim((string) ($user->email ?? '')),
            ],
        ]);
    }

    public function donationPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'campaign_id' => ['nullable', 'string', 'max:120'],
            'campaign_name' => ['nullable', 'string', 'max:160'],
            'cause' => ['required', 'string', 'max:120'],
            'donor_name' => ['nullable', 'string', 'max:160'],
            'donor_email' => ['nullable', 'email:rfc', 'max:160'],
            'amount' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'size:3'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $preview = $this->buildDonationQuote($request->user(), $validated, true);

        return response()->json([
            'campaign' => $this->serializeDonationCampaign(
                $preview['campaign'],
                strtoupper((string) ($preview['quote']['source_currency'] ?? 'USD')),
            ),
            'donor' => $preview['donor'],
            'quote' => $preview['quote'],
            'source' => [
                'wallet' => [
                    'available_balance' => (float) $preview['quote']['available_balance'],
                    'post_transfer_balance' => (float) $preview['quote']['post_transfer_balance'],
                    'currency' => (string) $preview['quote']['source_currency'],
                ],
            ],
        ]);
    }

    public function donationStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'campaign_id' => ['nullable', 'string', 'max:120'],
            'campaign_name' => ['nullable', 'string', 'max:160'],
            'cause' => ['required', 'string', 'max:120'],
            'donor_name' => ['nullable', 'string', 'max:160'],
            'donor_email' => ['nullable', 'email:rfc', 'max:160'],
            'amount' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'size:3'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $quotePayload = $this->buildDonationQuote($user, $validated, true);
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);

        $result = DB::transaction(function () use ($user, $quotePayload, $validated): array {
            $campaignMeta = $quotePayload['campaign'];
            $campaignItem = ServiceCatalogItem::query()
                ->where('module', 'donation')
                ->where('category', 'campaign')
                ->where('code', $campaignMeta['id'])
                ->lockForUpdate()
                ->first();

            $tx = $this->walletFlow->record(
                $user,
                $quotePayload['wallet_model'],
                'donation',
                'debit',
                (float) $quotePayload['quote']['source_amount'],
                0,
                -(float) $quotePayload['quote']['total_debit'],
                sprintf('Donation to %s', (string) $campaignMeta['name']),
                [
                    'campaign_id' => (string) $campaignMeta['id'],
                    'campaign_name' => (string) $campaignMeta['name'],
                    'campaign_focus' => (string) ($campaignMeta['focus'] ?? ''),
                    'campaign_summary' => (string) ($campaignMeta['summary'] ?? ''),
                    'campaign_currency' => (string) ($campaignMeta['currency'] ?? 'USD'),
                    'campaign_target_amount' => (float) ($campaignMeta['target_amount'] ?? 0),
                    'campaign_raised_amount_before' => (float) ($campaignMeta['raised_amount'] ?? 0),
                    'campaign_received_amount' => (float) $quotePayload['quote']['payout_amount'],
                    'campaign_progress_percentage_before' => (float) ($campaignMeta['progress_percentage'] ?? 0),
                    'organization_name' => (string) ($campaignMeta['organization_name'] ?? ''),
                    'cause' => (string) ($quotePayload['donor']['cause'] ?? ''),
                    'donor_name' => (string) ($quotePayload['donor']['donor_name'] ?? ''),
                    'donor_email' => (string) ($quotePayload['donor']['donor_email'] ?? ''),
                    'impact_unit' => (string) ($campaignMeta['impact_unit'] ?? ''),
                    'impact_ratio' => (float) ($campaignMeta['impact_ratio'] ?? 0),
                    'impact_count' => (int) ($quotePayload['quote']['impact_count'] ?? 0),
                    'impact_summary' => (string) ($quotePayload['quote']['impact_summary'] ?? ''),
                    'source_currency' => (string) $quotePayload['quote']['source_currency'],
                    'source_amount' => (float) $quotePayload['quote']['source_amount'],
                    'source_fee' => 0.0,
                    'source_total_debit' => (float) $quotePayload['quote']['total_debit'],
                    'payout_currency' => (string) $quotePayload['quote']['payout_currency'],
                    'payout_amount' => (float) $quotePayload['quote']['payout_amount'],
                    'recipient_gets' => (float) $quotePayload['quote']['recipient_gets'],
                    'fx_rate' => (float) $quotePayload['quote']['fx_rate'],
                    'fx_label' => (string) ($quotePayload['quote']['fx_label'] ?? ''),
                    'settlement_eta' => (string) ($quotePayload['quote']['settlement_eta'] ?? 'Committed instantly'),
                    'processing_model' => 'internal_donation_commit',
                    'timeline' => [
                        [
                            'code' => 'submitted',
                            'label' => 'Submitted',
                            'description' => 'Your donation request was securely submitted to NyZen.',
                            'state' => 'done',
                            'at' => now()->toIso8601String(),
                        ],
                        [
                            'code' => 'committed',
                            'label' => 'Committed',
                            'description' => 'The donation amount was committed to the selected campaign instantly.',
                            'state' => 'done',
                            'at' => now()->toIso8601String(),
                        ],
                        [
                            'code' => 'impact_reporting',
                            'label' => 'Impact Reporting',
                            'description' => 'Campaign reporting and beneficiary updates continue after your donation is committed.',
                            'state' => 'active',
                            'at' => null,
                        ],
                    ],
                    'counterparty' => [
                        'type' => 'DONATION',
                        'name' => (string) $campaignMeta['name'],
                    ],
                    'note' => (string) ($validated['note'] ?? ''),
                ],
            );

            if ($campaignItem) {
                $storedMeta = is_array($campaignItem->meta) ? $campaignItem->meta : [];
                $storedMeta['raised_amount'] = round((float) ($storedMeta['raised_amount'] ?? 0) + (float) $quotePayload['quote']['payout_amount'], 2);
                $storedMeta['donation_count'] = (int) ($storedMeta['donation_count'] ?? 0) + 1;
                $storedMeta['last_donation_at'] = now()->toIso8601String();
                $campaignItem->update(['meta' => $storedMeta]);
                $campaignMeta = $this->normalizeDonationCampaignItem($campaignItem);
            }

            $campaignMeta['raised_amount'] = round((float) ($campaignMeta['raised_amount'] ?? 0), 2);
            $campaignMeta['progress_percentage'] = round(
                min(
                    100,
                    ((float) ($campaignMeta['target_amount'] ?? 0) > 0)
                        ? (((float) ($campaignMeta['raised_amount'] ?? 0) / (float) $campaignMeta['target_amount']) * 100)
                        : 0,
                ),
                2,
            );

            $meta = is_array($tx->meta) ? $tx->meta : [];
            $meta['campaign_raised_amount_after'] = (float) ($campaignMeta['raised_amount'] ?? 0);
            $meta['campaign_progress_percentage_after'] = (float) ($campaignMeta['progress_percentage'] ?? 0);
            $tx->update(['meta' => $meta]);
            $this->domainSync->sync($tx->fresh());

            return [
                'transaction' => $tx->fresh(),
                'campaign' => $campaignMeta,
            ];
        });

        $transaction = $result['transaction'];
        $campaign = $result['campaign'];
        $sourceCurrency = strtoupper((string) (($quotePayload['quote']['source_currency'] ?? 'USD')));
        $wallet = $quotePayload['wallet_model']->fresh();
        $donationPayment = DonationPayment::query()
            ->with('transaction')
            ->where('transaction_id', $transaction->id)
            ->first();

        return response()->json([
            'donation' => $donationPayment instanceof DonationPayment
                ? $this->serializeDonationPaymentRecord($donationPayment)
                : $this->serializeDonationTransaction($transaction),
            'transaction' => $this->serializeTransaction($transaction),
            'campaign' => $this->serializeDonationCampaign($campaign, $sourceCurrency),
            'preview' => $quotePayload['quote'],
            'new_balance' => round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2),
            'receipt' => [
                'verification_hash' => hash('sha256', $transaction->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    public function donationHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
            'status' => ['nullable', 'string', 'max:40'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $limit = (int) ($validated['limit'] ?? 20);
        $query = DonationPayment::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->latest('id');

        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }

        $rows = $query->paginate($limit);
        $walletSummary = $this->walletFlow->summarizeWallets($user);
        $activeCurrency = strtoupper((string) ($walletSummary['active_currency'] ?? $this->walletFlow->resolveCurrency($user)));
        $allDonations = DonationPayment::query()
            ->where('user_id', $user->id)
            ->get();

        return response()->json([
            'donations' => collect($rows->items())->map(fn (DonationPayment $row): array => $this->serializeDonationPaymentRecord($row))->values(),
            'summary' => [
                'total_donated' => round($allDonations->reduce(function (float $carry, DonationPayment $row) use ($activeCurrency): float {
                    $sourceAmount = round((float) ($row->source_total_debit ?? $row->source_amount ?? 0), 2);
                    $sourceCurrency = strtoupper((string) ($row->source_currency ?: 'USD'));

                    return $carry + $this->walletFlow->convertAmount($sourceAmount, $sourceCurrency, $activeCurrency);
                }, 0.0), 2),
                'total_donated_currency' => $activeCurrency,
                'campaigns_supported' => $allDonations
                    ->map(fn (DonationPayment $row): string => strtolower((string) ($row->campaign_id ?? '')))
                    ->filter()
                    ->unique()
                    ->count(),
                'donations_count' => $allDonations->count(),
            ],
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function donationDetails(Request $request, string $id): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $row = DonationPayment::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)
                    ->orWhere('reference', urldecode($id))
                    ->orWhereHas('transaction', function ($transactionBuilder) use ($id): void {
                        $transactionBuilder->where('tx_ref', urldecode($id));
                    });
            })
            ->firstOrFail();

        return response()->json([
            'donation' => $this->serializeDonationPaymentRecord($row),
        ]);
    }

    private function donationCauseCatalog(array $campaigns = []): array
    {
        $catalog = collect($campaigns)
            ->flatMap(fn (array $campaign): array => array_values((array) ($campaign['causes'] ?? [])))
            ->map(fn ($value): string => trim((string) $value))
            ->filter()
            ->unique()
            ->values()
            ->all();

        return $catalog !== []
            ? $catalog
            : ['General Support', 'Emergency Relief', 'Education Access', 'Healthcare Support', 'Food Support'];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function donationCampaignCatalog(): array
    {
        $catalog = $this->catalogItems('donation', 'campaign')
            ->map(fn (ServiceCatalogItem $item): array => $this->normalizeDonationCampaignItem($item))
            ->filter(fn (array $campaign): bool => $campaign['id'] !== '' && $campaign['name'] !== '')
            ->values()
            ->all();

        if ($catalog !== []) {
            return $catalog;
        }

        return [
            [
                'id' => 'global-relief-fund',
                'name' => 'Global Relief Fund',
                'subtitle' => 'Rapid response support for families affected by crises.',
                'focus' => 'Emergency Relief',
                'summary' => 'Help deliver emergency food, hygiene kits, and temporary shelter support.',
                'organization_name' => 'NyZen Relief Network',
                'currency' => 'USD',
                'target_amount' => 250000.0,
                'raised_amount' => 84250.0,
                'donation_count' => 1284,
                'beneficiary_count' => 9100,
                'color' => '#EF4444',
                'icon' => 'medkit-outline',
                'verified' => true,
                'country_scope' => 'Global',
                'impact_unit' => 'relief pack',
                'impact_ratio' => 15.0,
                'min_amount' => 5.0,
                'max_amount' => 5000.0,
                'suggested_amounts' => [10, 25, 50, 100, 250],
                'causes' => ['Emergency Relief', 'Food Support', 'Shelter Support'],
                'featured' => true,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function normalizeDonationCampaignItem(ServiceCatalogItem $item): array
    {
        $meta = is_array($item->meta) ? $item->meta : [];
        $targetAmount = round((float) ($meta['target_amount'] ?? 0), 2);
        $raisedAmount = round((float) ($meta['raised_amount'] ?? 0), 2);

        return [
            'id' => trim((string) ($item->code ?: ('donation-'.$item->id))),
            'name' => trim((string) $item->title),
            'subtitle' => trim((string) ($item->subtitle ?? '')),
            'focus' => trim((string) ($meta['focus'] ?? 'General Support')),
            'summary' => trim((string) ($meta['summary'] ?? '')),
            'organization_name' => trim((string) ($meta['organization_name'] ?? $item->title)),
            'currency' => strtoupper((string) ($meta['currency'] ?? 'USD')),
            'target_amount' => $targetAmount,
            'raised_amount' => $raisedAmount,
            'donation_count' => (int) ($meta['donation_count'] ?? 0),
            'beneficiary_count' => (int) ($meta['beneficiary_count'] ?? 0),
            'color' => trim((string) ($meta['color'] ?? '#6A38C2')),
            'icon' => trim((string) ($meta['icon'] ?? 'heart-outline')),
            'verified' => (bool) ($meta['verified'] ?? true),
            'country_scope' => trim((string) ($meta['country_scope'] ?? 'Global')),
            'impact_unit' => trim((string) ($meta['impact_unit'] ?? 'beneficiary action')),
            'impact_ratio' => round((float) ($meta['impact_ratio'] ?? 0), 2),
            'min_amount' => round((float) ($meta['min_amount'] ?? 1), 2),
            'max_amount' => round((float) ($meta['max_amount'] ?? 5000), 2),
            'suggested_amounts' => collect((array) ($meta['suggested_amounts'] ?? []))
                ->map(fn ($value): float => round((float) $value, 2))
                ->filter(fn (float $value): bool => $value > 0)
                ->values()
                ->all(),
            'causes' => collect((array) ($meta['causes'] ?? []))
                ->map(fn ($value): string => trim((string) $value))
                ->filter()
                ->values()
                ->all(),
            'featured' => (bool) ($meta['featured'] ?? false),
            'progress_percentage' => round(min(100, $targetAmount > 0 ? (($raisedAmount / $targetAmount) * 100) : 0), 2),
        ];
    }

    /**
     * @param  array<string, mixed>  $campaign
     * @return array<string, mixed>
     */
    private function serializeDonationCampaign(array $campaign, string $displayCurrency): array
    {
        $campaignCurrency = strtoupper((string) ($campaign['currency'] ?? 'USD'));
        $targetAmount = round((float) ($campaign['target_amount'] ?? 0), 2);
        $raisedAmount = round((float) ($campaign['raised_amount'] ?? 0), 2);
        $impactRatio = round((float) ($campaign['impact_ratio'] ?? 0), 2);
        $impactUnit = trim((string) ($campaign['impact_unit'] ?? ''));

        return [
            'id' => (string) ($campaign['id'] ?? ''),
            'name' => (string) ($campaign['name'] ?? ''),
            'subtitle' => (string) ($campaign['subtitle'] ?? ''),
            'focus' => (string) ($campaign['focus'] ?? 'General Support'),
            'summary' => (string) ($campaign['summary'] ?? ''),
            'organization_name' => (string) ($campaign['organization_name'] ?? ''),
            'currency' => $campaignCurrency,
            'target_amount' => $targetAmount,
            'raised_amount' => $raisedAmount,
            'progress_percentage' => round(min(100, $targetAmount > 0 ? (($raisedAmount / $targetAmount) * 100) : 0), 2),
            'donation_count' => (int) ($campaign['donation_count'] ?? 0),
            'beneficiary_count' => (int) ($campaign['beneficiary_count'] ?? 0),
            'color' => (string) ($campaign['color'] ?? '#6A38C2'),
            'icon' => (string) ($campaign['icon'] ?? 'heart-outline'),
            'verified' => (bool) ($campaign['verified'] ?? true),
            'country_scope' => (string) ($campaign['country_scope'] ?? 'Global'),
            'impact_unit' => $impactUnit,
            'impact_ratio' => $impactRatio,
            'impact_copy' => $impactRatio > 0 && $impactUnit !== ''
                ? sprintf('Every %.2f %s supports 1 %s.', $impactRatio, $campaignCurrency, $impactUnit)
                : null,
            'min_amount' => round((float) ($campaign['min_amount'] ?? 1), 2),
            'max_amount' => round((float) ($campaign['max_amount'] ?? 5000), 2),
            'suggested_amounts' => array_values((array) ($campaign['suggested_amounts'] ?? [])),
            'causes' => array_values((array) ($campaign['causes'] ?? [])),
            'featured' => (bool) ($campaign['featured'] ?? false),
            'target_amount_display' => round($this->walletFlow->convertAmount($targetAmount, $campaignCurrency, $displayCurrency), 2),
            'raised_amount_display' => round($this->walletFlow->convertAmount($raisedAmount, $campaignCurrency, $displayCurrency), 2),
            'display_currency' => strtoupper($displayCurrency),
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function buildDonationQuote(User $user, array $validated, bool $enforceBalance = true): array
    {
        $sourceCurrency = strtoupper((string) $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        ));
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2);
        $campaignId = strtolower(trim((string) ($validated['campaign_id'] ?? '')));
        $campaignName = strtolower(trim((string) ($validated['campaign_name'] ?? '')));
        $campaign = collect($this->donationCampaignCatalog())->first(function (array $item) use ($campaignId, $campaignName): bool {
            return strtolower((string) ($item['id'] ?? '')) === $campaignId
                || strtolower((string) ($item['name'] ?? '')) === $campaignName;
        });

        if (! is_array($campaign)) {
            throw ValidationException::withMessages([
                'campaign_id' => ['The selected donation campaign is unavailable.'],
            ]);
        }

        $cause = trim((string) ($validated['cause'] ?? ''));
        $allowedCauses = array_values((array) ($campaign['causes'] ?? []));
        if ($cause === '' || ($allowedCauses !== [] && ! in_array($cause, $allowedCauses, true))) {
            throw ValidationException::withMessages([
                'cause' => ['Select a valid donation cause for this campaign.'],
            ]);
        }

        $amount = round((float) ($validated['amount'] ?? 0), 2);
        $minAmount = round((float) ($campaign['min_amount'] ?? 1), 2);
        $maxAmount = round((float) ($campaign['max_amount'] ?? 5000), 2);
        if ($amount < $minAmount || $amount > $maxAmount) {
            throw ValidationException::withMessages([
                'amount' => [sprintf(
                    'This campaign accepts donations between %.2f %s and %.2f %s.',
                    $minAmount,
                    $sourceCurrency,
                    $maxAmount,
                    $sourceCurrency,
                )],
            ]);
        }

        $campaignCurrency = strtoupper((string) ($campaign['currency'] ?? 'USD'));
        $campaignReceive = round($this->walletFlow->convertAmount($amount, $sourceCurrency, $campaignCurrency), 2);
        $totalDebit = $amount;
        $postTransferBalance = round($availableBalance - $totalDebit, 2);

        if ($enforceBalance && $postTransferBalance < 0) {
            throw ValidationException::withMessages([
                'amount' => [sprintf(
                    'Insufficient balance. You need %.2f %s to complete this donation, but your available balance is %.2f %s.',
                    $totalDebit,
                    $sourceCurrency,
                    $availableBalance,
                    $sourceCurrency,
                )],
            ]);
        }

        $impactRatio = round((float) ($campaign['impact_ratio'] ?? 0), 2);
        $impactUnit = trim((string) ($campaign['impact_unit'] ?? ''));
        $impactCount = ($impactRatio > 0 && $impactUnit !== '') ? (int) floor($campaignReceive / $impactRatio) : 0;
        $impactSummary = $impactCount > 0 && $impactUnit !== ''
            ? sprintf('Estimated impact: %d %s supported.', $impactCount, $impactUnit)
            : 'Your donation will be committed instantly to this campaign.';
        $fxRate = round($this->walletFlow->convertAmount(1, $sourceCurrency, $campaignCurrency), 6);
        $projectedRaised = round((float) ($campaign['raised_amount'] ?? 0) + $campaignReceive, 2);
        $campaign['projected_raised_amount'] = $projectedRaised;
        $campaign['progress_percentage'] = round(
            min(
                100,
                ((float) ($campaign['target_amount'] ?? 0) > 0)
                    ? (($projectedRaised / (float) $campaign['target_amount']) * 100)
                    : 0,
            ),
            2,
        );

        return [
            'campaign' => $campaign,
            'donor' => [
                'cause' => $cause,
                'donor_name' => trim((string) ($validated['donor_name'] ?? '')) ?: null,
                'donor_email' => trim((string) ($validated['donor_email'] ?? '')) ?: null,
            ],
            'wallet_model' => $wallet,
            'quote' => [
                'source_currency' => $sourceCurrency,
                'source_amount' => $amount,
                'source_fee' => 0.0,
                'total_debit' => $totalDebit,
                'available_balance' => $availableBalance,
                'post_transfer_balance' => $postTransferBalance,
                'payout_currency' => $campaignCurrency,
                'payout_amount' => $campaignReceive,
                'recipient_gets' => $campaignReceive,
                'fx_rate' => $fxRate,
                'fx_label' => sprintf('1 %s = %.4f %s', $sourceCurrency, $fxRate, $campaignCurrency),
                'settlement_eta' => 'Committed instantly',
                'processing_model' => 'internal_donation_commit',
                'impact_count' => $impactCount,
                'impact_unit' => $impactUnit,
                'impact_summary' => $impactSummary,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeDonationTransaction(Transaction $tx): array
    {
        $base = $this->serializeTransaction($tx);
        $meta = is_array($tx->meta) ? $tx->meta : [];

        return array_merge($base, [
            'campaign_id' => $meta['campaign_id'] ?? null,
            'campaign_name' => $meta['campaign_name'] ?? data_get($meta, 'counterparty.name') ?? null,
            'campaign_focus' => $meta['campaign_focus'] ?? null,
            'campaign_summary' => $meta['campaign_summary'] ?? null,
            'campaign_currency' => $meta['campaign_currency'] ?? null,
            'campaign_target_amount' => $meta['campaign_target_amount'] ?? null,
            'campaign_raised_amount' => $meta['campaign_raised_amount_after'] ?? $meta['campaign_raised_amount_before'] ?? null,
            'campaign_progress_percentage' => $meta['campaign_progress_percentage_after'] ?? $meta['campaign_progress_percentage_before'] ?? null,
            'organization_name' => $meta['organization_name'] ?? null,
            'cause' => $meta['cause'] ?? null,
            'donor_name' => $meta['donor_name'] ?? null,
            'donor_email' => $meta['donor_email'] ?? null,
            'source_currency' => $meta['source_currency'] ?? $tx->currency,
            'source_amount' => $meta['source_amount'] ?? $tx->amount,
            'source_fee' => $meta['source_fee'] ?? $tx->fee,
            'source_total_debit' => $meta['source_total_debit'] ?? abs((float) $tx->net_amount),
            'payout_currency' => $meta['payout_currency'] ?? $tx->currency,
            'payout_amount' => $meta['payout_amount'] ?? $tx->amount,
            'recipient_gets' => $meta['recipient_gets'] ?? $tx->amount,
            'impact_count' => $meta['impact_count'] ?? 0,
            'impact_unit' => $meta['impact_unit'] ?? null,
            'impact_summary' => $meta['impact_summary'] ?? null,
            'fx_label' => $meta['fx_label'] ?? null,
            'settlement_eta' => $meta['settlement_eta'] ?? 'Committed instantly',
            'timeline' => $meta['timeline'] ?? [
                [
                    'code' => 'submitted',
                    'label' => 'Submitted',
                    'description' => 'Your donation request was securely submitted to NyZen.',
                    'state' => 'done',
                    'at' => optional($tx->created_at)?->toIso8601String(),
                ],
                [
                    'code' => 'committed',
                    'label' => 'Committed',
                    'description' => 'The donation amount was committed to the selected campaign instantly.',
                    'state' => 'done',
                    'at' => optional($tx->created_at)?->toIso8601String(),
                ],
                [
                    'code' => 'impact_reporting',
                    'label' => 'Impact Reporting',
                    'description' => 'Campaign reporting and beneficiary updates continue after your donation is committed.',
                    'state' => 'active',
                    'at' => null,
                ],
            ],
        ]);
    }

    public function remittanceCreate(): JsonResponse
    {
        /** @var User $user */
        $user = request()->user();
        $this->remittanceLifecycle->processDueRemittancesForUser($user);
        $walletSummary = $this->walletFlow->summarizeWallets($user);
        $activeCurrency = (string) ($walletSummary['active_currency'] ?? $this->walletFlow->resolveCurrency($user));
        $corridors = collect($this->remittanceCorridorCatalog($user, $activeCurrency))
            ->values()
            ->map(fn (array $corridor): array => $this->serializeRemittanceCorridor($corridor, $activeCurrency))
            ->values();

        return response()->json([
            'corridors' => $corridors,
            'delivery_methods' => array_values($this->remittanceDeliveryMethodCatalog()),
            'purposes' => $this->remittancePurposeCatalog(),
            'source' => [
                'wallet' => $walletSummary['wallet'],
                'wallets' => $walletSummary['wallets'],
                'supported_currencies' => $walletSummary['supported_currencies'],
                'active_currency' => $walletSummary['active_currency'],
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $walletSummary['active_currency'],
            'beneficiaries' => $this->serializeRemittanceBeneficiaryCollection(
                RemittanceBeneficiary::query()
                    ->where('user_id', $user->id)
                    ->where('is_active', true)
                    ->orderByDesc('is_favorite')
                    ->orderByDesc('last_used_at')
                    ->orderByDesc('id')
                    ->limit(12)
                    ->get(),
            ),
        ]);
    }

    public function remittancePreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'beneficiary_id' => ['nullable', 'integer'],
            'corridor_id' => ['required', 'string', 'max:120'],
            'delivery_method' => ['required', 'string', 'max:80'],
            'recipient_name' => ['required', 'string', 'max:140'],
            'recipient_phone' => ['nullable', 'string', 'max:40'],
            'recipient_address' => ['nullable', 'string', 'max:255'],
            'payout_account' => ['required', 'string', 'max:120'],
            'payout_provider' => ['nullable', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'size:3'],
            'purpose' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $quote = $this->buildRemittanceQuote($request->user(), $validated, true);
        $quoteRecord = $this->storeRemittanceQuote($request->user(), $validated, $quote);
        $quotePayload = array_merge($quote['quote'], [
            'quote_id' => $quoteRecord->quote_id,
            'expires_at' => $quoteRecord->expires_at?->toIso8601String(),
            'is_expired' => $quoteRecord->expires_at?->isPast() ?? false,
        ]);

        return response()->json([
            'corridor' => $quote['corridor'],
            'delivery_method' => $quote['delivery_method'],
            'recipient' => $quote['recipient'],
            'source' => $quote['source'],
            'quote' => $quotePayload,
            'quote_id' => $quoteRecord->quote_id,
            'expires_at' => $quoteRecord->expires_at?->toIso8601String(),
            'purposes' => $this->remittancePurposeCatalog(),
        ]);
    }

    public function remittanceStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'quote_id' => ['nullable', 'string', 'max:80'],
            'beneficiary_id' => ['nullable', 'integer'],
            'corridor_id' => ['required', 'string', 'max:120'],
            'delivery_method' => ['required', 'string', 'max:80'],
            'recipient_name' => ['required', 'string', 'max:140'],
            'recipient_phone' => ['nullable', 'string', 'max:40'],
            'recipient_address' => ['nullable', 'string', 'max:255'],
            'payout_account' => ['required', 'string', 'max:120'],
            'payout_provider' => ['nullable', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'purpose' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'size:3'],
            'save_beneficiary' => ['nullable', 'boolean'],
            'beneficiary_nickname' => ['nullable', 'string', 'max:140'],
            'is_favorite' => ['nullable', 'boolean'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);
        ['quote' => $quote, 'quote_record' => $quoteRecord] = $this->resolveRemittanceQuoteForStore($user, $validated);
        $wallet = $quote['wallet_model'];
        $corridor = $quote['corridor'];
        $deliveryMethod = $quote['delivery_method'];
        $recipient = $quote['recipient'];
        $sourceCurrency = (string) ($quote['quote']['source_currency'] ?? $wallet->currency);
        $sourceAmount = round((float) ($quote['quote']['source_amount'] ?? 0), 2);
        $sourceFee = round((float) ($quote['quote']['source_fee'] ?? 0), 2);
        $totalDebit = round((float) ($quote['quote']['total_debit'] ?? 0), 2);
        $payoutAmount = round((float) ($quote['quote']['payout_amount'] ?? 0), 2);
        $submittedAt = now()->toIso8601String();
        $timeline = $this->remittanceTimeline(
            $submittedAt,
            (string) ($quote['quote']['settlement_eta'] ?? 'Processing within 2 hours'),
        );
        $manualStatusSchedule = $this->remittanceManualStatusSchedule(
            now(),
            (string) ($deliveryMethod['code'] ?? 'BANK_DEPOSIT'),
        );
        /** @var Transaction $tx */
        $tx = null;
        /** @var RemittanceBeneficiary|null $savedBeneficiary */
        $savedBeneficiary = null;
        $displayBalance = DB::transaction(function () use (
            $validated,
            $user,
            $wallet,
            $sourceAmount,
            $sourceFee,
            $totalDebit,
            $recipient,
            $corridor,
            $deliveryMethod,
            $sourceCurrency,
            $payoutAmount,
            $quote,
            $timeline,
            $manualStatusSchedule,
            $quoteRecord,
            &$tx,
            &$savedBeneficiary
        ): float {
            $savedBeneficiary = $this->upsertRemittanceBeneficiaryFromQuote($user, $quote, $validated);

            $tx = $this->walletFlow->record(
                $user,
                $wallet,
                'remittance',
                'debit',
                $sourceAmount,
                $sourceFee,
                -$totalDebit,
                $validated['note'] ?? ('Remittance to '.($recipient['recipient_name'] ?? 'recipient')),
                [
                    'corridor_id' => $corridor['id'],
                    'corridor_name' => $corridor['name'],
                    'corridor_country' => $corridor['country'],
                    'corridor_country_code' => $corridor['country_code'],
                    'country' => $corridor['country'],
                    'delivery_method' => $deliveryMethod['code'],
                    'delivery_method_label' => $deliveryMethod['label'],
                    'payout_provider' => $recipient['payout_provider'] ?? null,
                    'recipient_name' => $recipient['recipient_name'],
                    'receiver' => $recipient['recipient_name'],
                    'recipient_phone' => $recipient['recipient_phone'] ?? null,
                    'recipient_address' => $recipient['recipient_address'] ?? null,
                    'payout_account' => $recipient['payout_account'],
                    'masked_payout_account' => $recipient['masked_payout_account'],
                    'purpose' => $validated['purpose'] ?? 'Family Support',
                    'processing_model' => 'manual',
                    'manual_status_schedule' => $manualStatusSchedule,
                    'source_currency' => $sourceCurrency,
                    'source_amount' => $sourceAmount,
                    'source_fee' => $sourceFee,
                    'source_total_debit' => $totalDebit,
                    'payout_currency' => (string) ($quote['quote']['payout_currency'] ?? $sourceCurrency),
                    'payout_amount' => $payoutAmount,
                    'payout_fee' => (float) ($quote['quote']['payout_fee'] ?? 0),
                    'recipient_gets' => $payoutAmount,
                    'fx_rate' => (float) ($quote['quote']['fx_rate'] ?? 1),
                    'fx_label' => (string) ($quote['quote']['fx_label'] ?? ''),
                    'settlement_eta' => (string) ($quote['quote']['settlement_eta'] ?? 'Processing within 2 hours'),
                    'timeline' => $timeline,
                    'quote_id' => $quoteRecord?->quote_id,
                    'beneficiary_id' => $savedBeneficiary?->id,
                    'counterparty' => [
                        'type' => 'REMITTANCE',
                        'name' => $recipient['recipient_name'],
                        'country' => $corridor['country'],
                        'delivery_method' => $deliveryMethod['label'],
                    ],
                    'note' => $validated['note'] ?? null,
                ],
                'pending_review',
            );

            $this->syncRemittanceStatusLogs($tx, $timeline);
            $this->markRemittanceQuoteUsed($quoteRecord, $tx);

            return (float) $this->walletFlow->displayBalance($wallet->fresh(), $sourceCurrency);
        });

        return response()->json([
            'remittance' => [
                'remittance_id' => 'remittance-'.$tx->id,
                'amount' => $payoutAmount,
                'payout_currency' => (string) ($quote['quote']['payout_currency'] ?? $sourceCurrency),
                'wallet_debit_amount' => $totalDebit,
                'wallet_debit_currency' => $sourceCurrency,
                'charge' => $sourceFee,
                'status' => 'PENDING_REVIEW',
                'status_text' => 'Pending Review',
                'created_at' => optional($tx->created_at)?->toIso8601String(),
                'recipient_name' => $recipient['recipient_name'],
                'destination_country' => $corridor['country'],
                'delivery_method' => $deliveryMethod['label'],
                'timeline' => $this->timelineFromRemittanceLogs($tx),
                'quote_id' => $quoteRecord?->quote_id,
            ],
            'transaction' => $this->attachRemittancePersistence($tx, $this->serializeTransaction($tx)),
            'new_balance' => $displayBalance,
            'preview' => array_merge($quote['quote'], [
                'quote_id' => $quoteRecord?->quote_id,
                'expires_at' => $quoteRecord?->expires_at?->toIso8601String(),
            ]),
            'beneficiary' => $savedBeneficiary ? $this->serializeRemittanceBeneficiary($savedBeneficiary) : null,
            'receipt' => [
                'verification_hash' => hash('sha256', $tx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    public function remittanceHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
        ]);

        $this->remittanceLifecycle->processDueRemittancesForUser($request->user());
        $limit = (int) ($validated['limit'] ?? 20);
        $query = $request->user()->transactions()
            ->where('type', 'remittance')
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }

        $rows = $query->paginate($limit);

        return response()->json([
            'remittances' => collect($rows->items())
                ->map(fn (Transaction $tx): array => $this->attachRemittancePersistence($tx, $this->serializeTransaction($tx)))
                ->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function remittanceDetails(Request $request, string $id): JsonResponse
    {
        $this->remittanceLifecycle->processDueRemittancesForUser($request->user());
        $tx = $request->user()->transactions()
            ->where('type', 'remittance')
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)
                    ->orWhere('tx_ref', urldecode($id));
            })
            ->firstOrFail();

        return response()->json([
            'remittance' => $this->attachRemittancePersistence($tx, $this->serializeTransaction($tx)),
        ]);
    }

    public function remittanceBeneficiaries(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
            'q' => ['nullable', 'string', 'max:140'],
        ]);

        $this->remittanceLifecycle->processDueRemittancesForUser($request->user());
        $limit = (int) ($validated['limit'] ?? 30);
        $query = RemittanceBeneficiary::query()
            ->where('user_id', $request->user()->id)
            ->where('is_active', true)
            ->orderByDesc('is_favorite')
            ->orderByDesc('last_used_at')
            ->orderByDesc('id');

        if (! empty($validated['q'])) {
            $term = '%'.strtolower(trim((string) $validated['q'])).'%';
            $query->where(function ($builder) use ($term): void {
                $builder->whereRaw('LOWER(recipient_name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(COALESCE(nickname, "")) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(COALESCE(payout_provider, "")) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(payout_account) LIKE ?', [$term]);
            });
        }

        $rows = $query->limit($limit)->get();

        return response()->json([
            'beneficiaries' => $this->serializeRemittanceBeneficiaryCollection($rows),
            'pagination' => ['total' => $rows->count()],
        ]);
    }

    public function remittanceBeneficiaryStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'nickname' => ['nullable', 'string', 'max:140'],
            'recipient_name' => ['required', 'string', 'max:140'],
            'recipient_phone' => ['nullable', 'string', 'max:40'],
            'recipient_address' => ['nullable', 'string', 'max:255'],
            'corridor_id' => ['required', 'string', 'max:120'],
            'corridor_name' => ['nullable', 'string', 'max:140'],
            'corridor_country' => ['nullable', 'string', 'max:140'],
            'corridor_country_code' => ['nullable', 'string', 'max:6'],
            'delivery_method' => ['required', 'string', 'max:80'],
            'payout_currency' => ['required', 'string', 'size:3'],
            'payout_account' => ['required', 'string', 'max:120'],
            'payout_provider' => ['nullable', 'string', 'max:120'],
            'purpose' => ['nullable', 'string', 'max:120'],
            'is_favorite' => ['nullable', 'boolean'],
        ]);

        $item = RemittanceBeneficiary::query()->create([
            'user_id' => $request->user()->id,
            'nickname' => trim((string) ($validated['nickname'] ?? '')) ?: null,
            'recipient_name' => trim((string) $validated['recipient_name']),
            'recipient_phone' => trim((string) ($validated['recipient_phone'] ?? '')) ?: null,
            'recipient_address' => trim((string) ($validated['recipient_address'] ?? '')) ?: null,
            'corridor_id' => strtolower(trim((string) $validated['corridor_id'])),
            'corridor_name' => trim((string) ($validated['corridor_name'] ?? '')) ?: null,
            'corridor_country' => trim((string) ($validated['corridor_country'] ?? '')) ?: null,
            'corridor_country_code' => strtoupper(trim((string) ($validated['corridor_country_code'] ?? ''))) ?: null,
            'delivery_method' => strtoupper(trim((string) $validated['delivery_method'])),
            'payout_currency' => strtoupper(trim((string) $validated['payout_currency'])),
            'payout_account' => preg_replace('/\s+/', '', trim((string) $validated['payout_account'])) ?: '',
            'payout_provider' => trim((string) ($validated['payout_provider'] ?? '')) ?: null,
            'purpose' => trim((string) ($validated['purpose'] ?? '')) ?: null,
            'is_favorite' => (bool) ($validated['is_favorite'] ?? false),
            'last_used_at' => now(),
        ]);

        return response()->json([
            'beneficiary' => $this->serializeRemittanceBeneficiary($item),
        ]);
    }

    public function remittanceBeneficiaryUpdate(Request $request, string $id): JsonResponse
    {
        $validated = $request->validate([
            'nickname' => ['nullable', 'string', 'max:140'],
            'recipient_name' => ['nullable', 'string', 'max:140'],
            'recipient_phone' => ['nullable', 'string', 'max:40'],
            'recipient_address' => ['nullable', 'string', 'max:255'],
            'corridor_id' => ['nullable', 'string', 'max:120'],
            'corridor_name' => ['nullable', 'string', 'max:140'],
            'corridor_country' => ['nullable', 'string', 'max:140'],
            'corridor_country_code' => ['nullable', 'string', 'max:6'],
            'delivery_method' => ['nullable', 'string', 'max:80'],
            'payout_currency' => ['nullable', 'string', 'size:3'],
            'payout_account' => ['nullable', 'string', 'max:120'],
            'payout_provider' => ['nullable', 'string', 'max:120'],
            'purpose' => ['nullable', 'string', 'max:120'],
            'is_favorite' => ['nullable', 'boolean'],
        ]);

        $item = RemittanceBeneficiary::query()
            ->where('user_id', $request->user()->id)
            ->where('id', $id)
            ->firstOrFail();

        $payload = [];
        foreach ([
            'nickname',
            'recipient_name',
            'recipient_phone',
            'recipient_address',
            'corridor_name',
            'corridor_country',
            'payout_provider',
            'purpose',
        ] as $key) {
            if (array_key_exists($key, $validated)) {
                $value = trim((string) ($validated[$key] ?? ''));
                $payload[$key] = $value !== '' ? $value : null;
            }
        }

        if (array_key_exists('corridor_id', $validated)) {
            $payload['corridor_id'] = strtolower(trim((string) $validated['corridor_id']));
        }
        if (array_key_exists('corridor_country_code', $validated)) {
            $value = strtoupper(trim((string) ($validated['corridor_country_code'] ?? '')));
            $payload['corridor_country_code'] = $value !== '' ? $value : null;
        }
        if (array_key_exists('delivery_method', $validated)) {
            $payload['delivery_method'] = strtoupper(trim((string) $validated['delivery_method']));
        }
        if (array_key_exists('payout_currency', $validated)) {
            $payload['payout_currency'] = strtoupper(trim((string) $validated['payout_currency']));
        }
        if (array_key_exists('payout_account', $validated)) {
            $payload['payout_account'] = preg_replace('/\s+/', '', trim((string) $validated['payout_account'])) ?: '';
        }
        if (array_key_exists('is_favorite', $validated)) {
            $payload['is_favorite'] = (bool) $validated['is_favorite'];
        }

        if ($payload === []) {
            return response()->json([
                'beneficiary' => $this->serializeRemittanceBeneficiary($item),
            ]);
        }

        $meta = is_array($item->meta) ? $item->meta : [];
        if (isset($payload['payout_account']) && $payload['payout_account'] !== '') {
            $meta['masked_payout_account'] = $this->maskRemittanceAccount((string) $payload['payout_account']);
        }
        if (isset($payload['delivery_method'])) {
            $meta['delivery_method_label'] = $this->remittanceDeliveryMethodCatalog()[$payload['delivery_method']]['label']
                ?? (string) Str::of((string) $payload['delivery_method'])->replace('_', ' ')->title();
        }

        $payload['meta'] = $meta;

        $item->fill($payload)->save();

        return response()->json([
            'beneficiary' => $this->serializeRemittanceBeneficiary($item->fresh()),
        ]);
    }

    public function remittanceBeneficiaryDelete(Request $request, string $id): JsonResponse
    {
        $item = RemittanceBeneficiary::query()
            ->where('user_id', $request->user()->id)
            ->where('id', $id)
            ->firstOrFail();

        $item->forceFill(['is_active' => false])->save();

        return response()->json([
            'ok' => true,
        ]);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function remittancePurposeCatalog(): array
    {
        return [
            'Family Support',
            'Salary Support',
            'Education',
            'Medical',
            'Emergency Support',
            'Business Support',
        ];
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function remittanceDeliveryMethodCatalog(): array
    {
        return [
            'BANK_DEPOSIT' => [
                'code' => 'BANK_DEPOSIT',
                'label' => 'Bank Deposit',
                'description' => 'Direct payout to the recipient bank account.',
                'account_label' => 'Account Number',
                'account_placeholder' => 'Enter recipient account number',
                'provider_label' => 'Bank Name',
                'provider_placeholder' => 'Enter recipient bank name',
                'requires_provider' => true,
                'requires_phone' => false,
                'requires_address' => false,
            ],
            'MOBILE_WALLET' => [
                'code' => 'MOBILE_WALLET',
                'label' => 'Mobile Wallet',
                'description' => 'Manual payout to a supported local wallet.',
                'account_label' => 'Wallet Number',
                'account_placeholder' => 'Enter recipient wallet number',
                'provider_label' => 'Wallet Provider',
                'provider_placeholder' => 'Enter wallet provider',
                'requires_provider' => true,
                'requires_phone' => true,
                'requires_address' => false,
            ],
            'CASH_PICKUP' => [
                'code' => 'CASH_PICKUP',
                'label' => 'Cash Pickup',
                'description' => 'Recipient collects cash after manual payout approval.',
                'account_label' => 'Pickup Contact',
                'account_placeholder' => 'Enter recipient pickup contact',
                'provider_label' => 'Pickup Partner',
                'provider_placeholder' => 'Optional payout partner',
                'requires_provider' => false,
                'requires_phone' => true,
                'requires_address' => true,
            ],
        ];
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function remittanceCorridorCatalog(User $user, ?string $sourceCurrency = null): array
    {
        $this->walletFlow->resolveCurrency($user, $sourceCurrency);
        $defaults = [
            'rm-1' => [
                'id' => 'rm-1',
                'code' => 'RM-1',
                'name' => 'Bangladesh',
                'country' => 'Bangladesh',
                'country_code' => 'BD',
                'payout_currency' => 'BDT',
                'color' => '#16A34A',
                'min_amount' => 1000,
                'max_amount' => 300000,
                'popular' => true,
                'sort_order' => 1,
                'fee_note' => 'Wallet and cash pickup payouts may take longer during compliance review.',
                'default_delivery_method' => 'MOBILE_WALLET',
                'supported_delivery_methods' => ['BANK_DEPOSIT', 'MOBILE_WALLET', 'CASH_PICKUP'],
                'delivery_fees' => [
                    'BANK_DEPOSIT' => ['fixed' => 120, 'percent' => 0.45],
                    'MOBILE_WALLET' => ['fixed' => 90, 'percent' => 0.55],
                    'CASH_PICKUP' => ['fixed' => 150, 'percent' => 0.65],
                ],
                'settlement_eta' => 'Processing within 2 hours',
                'settlement_eta_by_method' => [
                    'BANK_DEPOSIT' => 'Processing within 2 hours',
                    'MOBILE_WALLET' => 'Processing within 60 minutes',
                    'CASH_PICKUP' => 'Processing within 4 hours',
                ],
            ],
            'rm-2' => [
                'id' => 'rm-2',
                'code' => 'RM-2',
                'name' => 'United Kingdom',
                'country' => 'United Kingdom',
                'country_code' => 'GB',
                'payout_currency' => 'GBP',
                'color' => '#4F46E5',
                'min_amount' => 25,
                'max_amount' => 2500,
                'popular' => true,
                'sort_order' => 2,
                'fee_note' => 'GBP payouts are reviewed manually before release to the partner bank.',
                'default_delivery_method' => 'BANK_DEPOSIT',
                'supported_delivery_methods' => ['BANK_DEPOSIT', 'CASH_PICKUP'],
                'delivery_fees' => [
                    'BANK_DEPOSIT' => ['fixed' => 2.75, 'percent' => 0.40],
                    'CASH_PICKUP' => ['fixed' => 4.25, 'percent' => 0.60],
                ],
                'settlement_eta' => 'Processing within 1 business day',
                'settlement_eta_by_method' => [
                    'BANK_DEPOSIT' => 'Processing within 1 business day',
                    'CASH_PICKUP' => 'Processing within 2 business days',
                ],
            ],
            'rm-3' => [
                'id' => 'rm-3',
                'code' => 'RM-3',
                'name' => 'Euro Area',
                'country' => 'Euro Area',
                'country_code' => 'EU',
                'payout_currency' => 'EUR',
                'color' => '#0EA5E9',
                'min_amount' => 25,
                'max_amount' => 2500,
                'popular' => false,
                'sort_order' => 3,
                'fee_note' => 'SEPA-aligned payouts remain subject to manual partner verification.',
                'default_delivery_method' => 'BANK_DEPOSIT',
                'supported_delivery_methods' => ['BANK_DEPOSIT', 'CASH_PICKUP'],
                'delivery_fees' => [
                    'BANK_DEPOSIT' => ['fixed' => 2.40, 'percent' => 0.35],
                    'CASH_PICKUP' => ['fixed' => 4.00, 'percent' => 0.55],
                ],
                'settlement_eta' => 'Processing within 1 business day',
                'settlement_eta_by_method' => [
                    'BANK_DEPOSIT' => 'Processing within 1 business day',
                    'CASH_PICKUP' => 'Processing within 2 business days',
                ],
            ],
            'rm-4' => [
                'id' => 'rm-4',
                'code' => 'RM-4',
                'name' => 'United Arab Emirates',
                'country' => 'United Arab Emirates',
                'country_code' => 'AE',
                'payout_currency' => 'AED',
                'color' => '#F97316',
                'min_amount' => 100,
                'max_amount' => 15000,
                'popular' => true,
                'sort_order' => 4,
                'fee_note' => 'AED payouts are processed through local settlement partners.',
                'default_delivery_method' => 'BANK_DEPOSIT',
                'supported_delivery_methods' => ['BANK_DEPOSIT', 'CASH_PICKUP'],
                'delivery_fees' => [
                    'BANK_DEPOSIT' => ['fixed' => 8.00, 'percent' => 0.40],
                    'CASH_PICKUP' => ['fixed' => 12.00, 'percent' => 0.60],
                ],
                'settlement_eta' => 'Processing within 1 business day',
                'settlement_eta_by_method' => [
                    'BANK_DEPOSIT' => 'Processing within 1 business day',
                    'CASH_PICKUP' => 'Processing within 2 business days',
                ],
            ],
            'rm-5' => [
                'id' => 'rm-5',
                'code' => 'RM-5',
                'name' => 'India',
                'country' => 'India',
                'country_code' => 'IN',
                'payout_currency' => 'INR',
                'color' => '#22C55E',
                'min_amount' => 1000,
                'max_amount' => 200000,
                'popular' => false,
                'sort_order' => 5,
                'fee_note' => 'INR payouts are queued for compliance screening before release.',
                'default_delivery_method' => 'BANK_DEPOSIT',
                'supported_delivery_methods' => ['BANK_DEPOSIT', 'CASH_PICKUP'],
                'delivery_fees' => [
                    'BANK_DEPOSIT' => ['fixed' => 95, 'percent' => 0.45],
                    'CASH_PICKUP' => ['fixed' => 150, 'percent' => 0.65],
                ],
                'settlement_eta' => 'Processing within 1 business day',
                'settlement_eta_by_method' => [
                    'BANK_DEPOSIT' => 'Processing within 1 business day',
                    'CASH_PICKUP' => 'Processing within 2 business days',
                ],
            ],
        ];

        $catalog = $this->catalogItems('remittance', 'corridor')
            ->reduce(function (array $carry, ServiceCatalogItem $item) use ($defaults): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $key = strtolower((string) ($item->code ?: ('rm-'.$item->id)));
                $base = $defaults[$key] ?? [
                    'id' => $key,
                    'code' => strtoupper($key),
                    'name' => $item->title,
                    'country' => $item->title,
                    'country_code' => strtoupper((string) ($meta['country_code'] ?? 'US')),
                    'payout_currency' => strtoupper((string) ($meta['payout_currency'] ?? $meta['currency'] ?? 'USD')),
                    'color' => '#14B8A6',
                    'min_amount' => 25,
                    'max_amount' => 2500,
                    'popular' => false,
                    'sort_order' => 99,
                    'fee_note' => 'Manual remittance processing applies before payout release.',
                    'default_delivery_method' => 'BANK_DEPOSIT',
                    'supported_delivery_methods' => ['BANK_DEPOSIT'],
                    'delivery_fees' => [
                        'BANK_DEPOSIT' => ['fixed' => 5, 'percent' => 0.5],
                    ],
                    'settlement_eta' => 'Processing within 1 business day',
                    'settlement_eta_by_method' => [
                        'BANK_DEPOSIT' => 'Processing within 1 business day',
                    ],
                ];

                $deliveryMethods = array_values(array_filter(array_map(
                    fn ($value) => strtoupper(trim((string) $value)),
                    (array) ($meta['supported_delivery_methods'] ?? $base['supported_delivery_methods']),
                )));
                $deliveryFees = is_array($meta['delivery_fees'] ?? null) ? $meta['delivery_fees'] : ($base['delivery_fees'] ?? []);
                $settlementEtaByMethod = is_array($meta['settlement_eta_by_method'] ?? null)
                    ? $meta['settlement_eta_by_method']
                    : ($base['settlement_eta_by_method'] ?? []);

                $carry[$base['id']] = array_merge($base, [
                    'name' => (string) ($meta['name'] ?? $base['name']),
                    'country' => (string) ($meta['country'] ?? $base['country']),
                    'country_code' => strtoupper((string) ($meta['country_code'] ?? $base['country_code'])),
                    'payout_currency' => strtoupper((string) ($meta['payout_currency'] ?? $meta['currency'] ?? $base['payout_currency'])),
                    'color' => (string) ($meta['color'] ?? $base['color']),
                    'min_amount' => (float) ($meta['min_amount'] ?? $base['min_amount']),
                    'max_amount' => (float) ($meta['max_amount'] ?? $base['max_amount']),
                    'popular' => (bool) ($meta['popular'] ?? $base['popular']),
                    'sort_order' => (int) ($item->sort_order ?? $meta['sort_order'] ?? $base['sort_order']),
                    'fee_note' => (string) ($meta['fee_note'] ?? $base['fee_note']),
                    'default_delivery_method' => strtoupper((string) ($meta['default_delivery_method'] ?? $base['default_delivery_method'])),
                    'supported_delivery_methods' => $deliveryMethods !== [] ? $deliveryMethods : $base['supported_delivery_methods'],
                    'delivery_fees' => $deliveryFees,
                    'settlement_eta' => (string) ($meta['settlement_eta'] ?? $base['settlement_eta']),
                    'settlement_eta_by_method' => $settlementEtaByMethod !== [] ? $settlementEtaByMethod : $base['settlement_eta_by_method'],
                ]);

                return $carry;
            }, $defaults);

        return collect($catalog)
            ->sortBy([
                ['popular', 'desc'],
                ['sort_order', 'asc'],
                ['name', 'asc'],
            ])
            ->mapWithKeys(fn (array $item): array => [$item['id'] => $item])
            ->all();
    }

    /**
     * @param  array<string, mixed>  $corridor
     * @return array<string, mixed>
     */
    private function serializeRemittanceCorridor(array $corridor, string $sourceCurrency): array
    {
        $payoutCurrency = strtoupper((string) ($corridor['payout_currency'] ?? 'USD'));
        $defaultDeliveryMethod = strtoupper((string) ($corridor['default_delivery_method'] ?? 'BANK_DEPOSIT'));
        $deliveryFees = is_array($corridor['delivery_fees'] ?? null) ? $corridor['delivery_fees'] : [];
        $defaultFee = is_array($deliveryFees[$defaultDeliveryMethod] ?? null) ? $deliveryFees[$defaultDeliveryMethod] : [];
        $baseFee = round((float) ($defaultFee['fixed'] ?? 0), 2);
        $baseFeeSource = round($this->walletFlow->convertAmount($baseFee, $payoutCurrency, $sourceCurrency), 2);
        $fxRate = round($this->walletFlow->convertAmount(1, $sourceCurrency, $payoutCurrency), 6);

        return [
            'id' => (string) $corridor['id'],
            'name' => (string) $corridor['name'],
            'country' => (string) $corridor['country'],
            'country_code' => (string) $corridor['country_code'],
            'currency' => $payoutCurrency,
            'payout_currency' => $payoutCurrency,
            'rate' => sprintf('1 %s = %.4f %s', strtoupper($sourceCurrency), $fxRate, $payoutCurrency),
            'fx_rate' => $fxRate,
            'base_fee' => $baseFee,
            'base_fee_currency' => $payoutCurrency,
            'base_fee_source_amount' => $baseFeeSource,
            'base_fee_source_currency' => strtoupper($sourceCurrency),
            'eta' => (string) ($corridor['settlement_eta'] ?? 'Processing within 2 hours'),
            'color' => (string) ($corridor['color'] ?? '#14B8A6'),
            'min_amount' => (float) ($corridor['min_amount'] ?? 0),
            'max_amount' => (float) ($corridor['max_amount'] ?? 0),
            'popular' => (bool) ($corridor['popular'] ?? false),
            'fee_note' => (string) ($corridor['fee_note'] ?? 'Manual remittance review applies before payout release.'),
            'default_delivery_method' => $defaultDeliveryMethod,
            'supported_delivery_methods' => array_values((array) ($corridor['supported_delivery_methods'] ?? [])),
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array<string, mixed>
     */
    private function buildRemittanceQuote(User $user, array $validated, bool $enforceBalance = true): array
    {
        $sourceCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2);

        $corridors = $this->remittanceCorridorCatalog($user, $sourceCurrency);
        $corridorId = strtolower(trim((string) ($validated['corridor_id'] ?? '')));
        $corridor = $corridors[$corridorId] ?? collect($corridors)->first(function (array $item) use ($corridorId): bool {
            return strtolower((string) ($item['id'] ?? '')) === $corridorId
                || strtolower((string) ($item['code'] ?? '')) === $corridorId
                || strtolower((string) ($item['country'] ?? '')) === $corridorId;
        });

        if (! is_array($corridor)) {
            throw ValidationException::withMessages([
                'corridor_id' => ['The selected remittance corridor is unavailable.'],
            ]);
        }

        $deliveryCatalog = $this->remittanceDeliveryMethodCatalog();
        $deliveryInput = strtoupper(trim((string) ($validated['delivery_method'] ?? '')));
        $deliveryMethod = $deliveryCatalog[$deliveryInput] ?? collect($deliveryCatalog)->first(function (array $item) use ($deliveryInput): bool {
            return strtoupper((string) ($item['code'] ?? '')) === $deliveryInput
                || strtoupper((string) ($item['label'] ?? '')) === $deliveryInput;
        });

        if (! is_array($deliveryMethod)) {
            throw ValidationException::withMessages([
                'delivery_method' => ['The selected delivery method is unavailable.'],
            ]);
        }

        $deliveryCode = strtoupper((string) ($deliveryMethod['code'] ?? 'BANK_DEPOSIT'));
        $supportedDeliveryMethods = array_values(array_map(
            static fn ($value) => strtoupper(trim((string) $value)),
            (array) ($corridor['supported_delivery_methods'] ?? []),
        ));
        if ($supportedDeliveryMethods !== [] && ! in_array($deliveryCode, $supportedDeliveryMethods, true)) {
            throw ValidationException::withMessages([
                'delivery_method' => ['This delivery method is not supported for the selected corridor.'],
            ]);
        }

        $recipientName = trim((string) ($validated['recipient_name'] ?? ''));
        $recipientPhone = trim((string) ($validated['recipient_phone'] ?? ''));
        $recipientAddress = trim((string) ($validated['recipient_address'] ?? ''));
        $payoutAccount = trim((string) ($validated['payout_account'] ?? ''));
        $payoutProvider = trim((string) ($validated['payout_provider'] ?? ''));

        if ($recipientName === '') {
            throw ValidationException::withMessages([
                'recipient_name' => ['Recipient name is required.'],
            ]);
        }

        if ((bool) ($deliveryMethod['requires_phone'] ?? false) && $recipientPhone === '') {
            throw ValidationException::withMessages([
                'recipient_phone' => ['Recipient phone is required for this delivery method.'],
            ]);
        }

        if ((bool) ($deliveryMethod['requires_address'] ?? false) && $recipientAddress === '') {
            throw ValidationException::withMessages([
                'recipient_address' => ['Recipient address is required for this delivery method.'],
            ]);
        }

        if ((bool) ($deliveryMethod['requires_provider'] ?? false) && $payoutProvider === '') {
            $providerLabel = trim((string) ($deliveryMethod['provider_label'] ?? 'Provider'));

            throw ValidationException::withMessages([
                'payout_provider' => [$providerLabel.' is required for this delivery method.'],
            ]);
        }

        if ($payoutAccount === '') {
            $accountLabel = trim((string) ($deliveryMethod['account_label'] ?? 'Account'));

            throw ValidationException::withMessages([
                'payout_account' => [$accountLabel.' is required.'],
            ]);
        }

        $payoutCurrency = strtoupper((string) ($corridor['payout_currency'] ?? $sourceCurrency));
        $payoutAmount = round((float) ($validated['amount'] ?? 0), 2);
        $minAmount = round((float) ($corridor['min_amount'] ?? 0), 2);
        $maxAmount = round((float) ($corridor['max_amount'] ?? 0), 2);
        if ($payoutAmount < $minAmount || ($maxAmount > 0 && $payoutAmount > $maxAmount)) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Amount must stay between %s and %s %s for this remittance corridor.',
                        number_format($minAmount, 2),
                        number_format($maxAmount, 2),
                        $payoutCurrency,
                    ),
                ],
            ]);
        }

        $deliveryFees = is_array($corridor['delivery_fees'] ?? null) ? $corridor['delivery_fees'] : [];
        $feeConfig = is_array($deliveryFees[$deliveryCode] ?? null) ? $deliveryFees[$deliveryCode] : [];
        $fixedFee = round((float) ($feeConfig['fixed'] ?? 0), 2);
        $percentFee = round((float) ($feeConfig['percent'] ?? 0), 6);
        $payoutFee = round($fixedFee + ($payoutAmount * $percentFee), 2);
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

        $settlementEtaByMethod = is_array($corridor['settlement_eta_by_method'] ?? null)
            ? $corridor['settlement_eta_by_method']
            : [];
        $settlementEta = trim((string) ($settlementEtaByMethod[$deliveryCode] ?? $corridor['settlement_eta'] ?? 'Processing within 2 hours'));
        if ($settlementEta === '') {
            $settlementEta = 'Processing within 2 hours';
        }

        $corridorPayload = array_merge(
            $corridor,
            $this->serializeRemittanceCorridor($corridor, $sourceCurrency),
        );
        $deliveryPayload = array_merge($deliveryMethod, [
            'code' => $deliveryCode,
            'settlement_eta' => $settlementEta,
        ]);
        $recipientPayload = [
            'recipient_name' => $recipientName,
            'recipient_phone' => $recipientPhone !== '' ? $recipientPhone : null,
            'recipient_address' => $recipientAddress !== '' ? $recipientAddress : null,
            'payout_account' => $payoutAccount,
            'masked_payout_account' => $this->maskRemittanceAccount($payoutAccount),
            'payout_provider' => $payoutProvider !== '' ? $payoutProvider : null,
        ];

        return [
            'wallet_model' => $wallet,
            'corridor' => $corridorPayload,
            'delivery_method' => $deliveryPayload,
            'recipient' => $recipientPayload,
            'source' => [
                'wallet' => [
                    'currency' => $sourceCurrency,
                    'available_balance' => $availableBalance,
                    'post_transfer_balance' => max(0, $postTransferBalance),
                ],
            ],
            'quote' => [
                'currency' => $sourceCurrency,
                'source_currency' => $sourceCurrency,
                'payout_currency' => $payoutCurrency,
                'amount' => $sourceAmount,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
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
                    : sprintf('No currency conversion required. %s payout and wallet debit match.', $payoutCurrency),
                'settlement_eta' => $settlementEta,
                'fee_note' => $conversionApplied
                    ? sprintf(
                        '%s + %s%% remittance fee applies in %s, then converts to %s for the wallet debit.',
                        number_format($fixedFee, 2).' '.$payoutCurrency,
                        number_format($percentFee * 100, 2),
                        $payoutCurrency,
                        $sourceCurrency,
                    )
                    : sprintf(
                        '%s + %s%% remittance fee applies to this payout.',
                        number_format($fixedFee, 2).' '.$payoutCurrency,
                        number_format($percentFee * 100, 2),
                    ),
            ],
        ];
    }

    private function maskRemittanceAccount(string $value): string
    {
        $trimmed = preg_replace('/\s+/', '', trim($value)) ?? '';
        if ($trimmed === '') {
            return '';
        }

        if (strlen($trimmed) <= 4) {
            return $trimmed;
        }

        return str_repeat('*', max(0, strlen($trimmed) - 4)).substr($trimmed, -4);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function remittanceTimeline(string $submittedAt, string $settlementEta): array
    {
        return [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your remittance request was received and secured by NyZen.',
                'at' => $submittedAt,
                'state' => 'done',
            ],
            [
                'code' => 'compliance_review',
                'label' => 'Compliance Review',
                'description' => 'We verify recipient details and corridor compliance before release.',
                'at' => null,
                'state' => 'active',
            ],
            [
                'code' => 'partner_processing',
                'label' => 'Partner Processing',
                'description' => 'The payout partner prepares delivery using the selected payout method.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'delivered',
                'label' => 'Delivered',
                'description' => trim($settlementEta) !== '' ? trim($settlementEta) : 'Expected after partner confirmation.',
                'at' => null,
                'state' => 'todo',
            ],
        ];
    }

    /**
     * @return array{submitted_at:string,compliance_review_at:string,partner_processing_at:string,delivered_at:string}
     */
    private function remittanceManualStatusSchedule(Carbon $submittedAt, string $deliveryMethod): array
    {
        $method = strtoupper(trim($deliveryMethod));
        $deliveryMinutes = match ($method) {
            'MOBILE_WALLET' => 30,
            'CASH_PICKUP' => 180,
            default => 90,
        };

        return [
            'submitted_at' => $submittedAt->copy()->toIso8601String(),
            'compliance_review_at' => $submittedAt->copy()->addMinutes(3)->toIso8601String(),
            'partner_processing_at' => $submittedAt->copy()->addMinutes(15)->toIso8601String(),
            'delivered_at' => $submittedAt->copy()->addMinutes($deliveryMinutes)->toIso8601String(),
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @param  array<string, mixed>  $quote
     */
    private function storeRemittanceQuote(User $user, array $validated, array $quote): RemittanceQuote
    {
        RemittanceQuote::query()
            ->where('user_id', $user->id)
            ->where('status', 'active')
            ->where('expires_at', '<', now())
            ->update(['status' => 'expired']);

        $expiresAt = now()->addSeconds(90);
        $quoteId = 'rq-'.Str::lower(Str::random(16));

        return RemittanceQuote::query()->create([
            'user_id' => $user->id,
            'quote_id' => $quoteId,
            'status' => 'active',
            'corridor_id' => (string) ($quote['corridor']['id'] ?? $validated['corridor_id']),
            'delivery_method' => (string) ($quote['delivery_method']['code'] ?? $validated['delivery_method']),
            'source_currency' => (string) ($quote['quote']['source_currency'] ?? $this->walletFlow->resolveCurrency($user)),
            'payout_currency' => (string) ($quote['quote']['payout_currency'] ?? $this->walletFlow->resolveCurrency($user)),
            'source_amount' => (float) ($quote['quote']['source_amount'] ?? 0),
            'source_fee' => (float) ($quote['quote']['source_fee'] ?? 0),
            'total_debit' => (float) ($quote['quote']['total_debit'] ?? 0),
            'payout_amount' => (float) ($quote['quote']['payout_amount'] ?? 0),
            'payout_fee' => (float) ($quote['quote']['payout_fee'] ?? 0),
            'recipient_gets' => (float) ($quote['quote']['recipient_gets'] ?? 0),
            'fx_rate' => (float) ($quote['quote']['fx_rate'] ?? 1),
            'expires_at' => $expiresAt,
            'payload' => [
                'validated' => $validated,
                'corridor' => $quote['corridor'],
                'delivery_method' => $quote['delivery_method'],
                'recipient' => $quote['recipient'],
                'source' => $quote['source'],
                'quote' => array_merge($quote['quote'], [
                    'quote_id' => $quoteId,
                    'expires_at' => $expiresAt->toIso8601String(),
                ]),
            ],
        ]);
    }

    /**
     * @param  array<string, mixed>  $validated
     * @return array{quote: array<string, mixed>, quote_record: ?RemittanceQuote}
     */
    private function resolveRemittanceQuoteForStore(User $user, array $validated): array
    {
        $quoteId = trim((string) ($validated['quote_id'] ?? ''));
        if ($quoteId === '') {
            return [
                'quote' => $this->buildRemittanceQuote($user, $validated, true),
                'quote_record' => null,
            ];
        }

        /** @var RemittanceQuote|null $quoteRecord */
        $quoteRecord = RemittanceQuote::query()
            ->where('user_id', $user->id)
            ->where('quote_id', $quoteId)
            ->first();

        if (! $quoteRecord instanceof RemittanceQuote) {
            throw ValidationException::withMessages([
                'quote_id' => ['The remittance quote could not be found. Refresh the quote and try again.'],
            ]);
        }

        if ((string) $quoteRecord->status !== 'active' || ($quoteRecord->expires_at && $quoteRecord->expires_at->isPast())) {
            $quoteRecord->forceFill([
                'status' => $quoteRecord->used_at ? 'used' : 'expired',
            ])->save();

            throw ValidationException::withMessages([
                'quote_id' => ['This remittance quote expired. Refresh the quote before submitting.'],
            ]);
        }

        $payload = is_array($quoteRecord->payload) ? $quoteRecord->payload : [];
        $this->assertRemittanceQuoteMatches($validated, $payload);

        $sourceCurrency = strtoupper((string) ($quoteRecord->source_currency ?: data_get($payload, 'quote.source_currency')));
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2);
        $totalDebit = round((float) ($quoteRecord->total_debit ?? data_get($payload, 'quote.total_debit', 0)), 2);
        $postTransferBalance = round($availableBalance - $totalDebit, 2);
        if ($postTransferBalance < 0) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. Total wallet debit is %s %s while your available balance is %s %s.',
                        number_format($totalDebit, 2),
                        $sourceCurrency,
                        number_format($availableBalance, 2),
                        $sourceCurrency,
                    ),
                ],
            ]);
        }

        $source = is_array($payload['source'] ?? null) ? $payload['source'] : [];
        data_set($source, 'wallet.currency', $sourceCurrency);
        data_set($source, 'wallet.available_balance', $availableBalance);
        data_set($source, 'wallet.post_transfer_balance', max(0, $postTransferBalance));

        return [
            'quote' => [
                'wallet_model' => $wallet,
                'corridor' => is_array($payload['corridor'] ?? null) ? $payload['corridor'] : [],
                'delivery_method' => is_array($payload['delivery_method'] ?? null) ? $payload['delivery_method'] : [],
                'recipient' => is_array($payload['recipient'] ?? null) ? $payload['recipient'] : [],
                'source' => $source,
                'quote' => array_merge(
                    is_array($payload['quote'] ?? null) ? $payload['quote'] : [],
                    [
                        'source_currency' => $sourceCurrency,
                        'available_balance' => $availableBalance,
                        'post_transfer_balance' => max(0, $postTransferBalance),
                        'quote_id' => $quoteRecord->quote_id,
                        'expires_at' => $quoteRecord->expires_at?->toIso8601String(),
                    ],
                ),
            ],
            'quote_record' => $quoteRecord,
        ];
    }

    /**
     * @param  array<string, mixed>  $validated
     * @param  array<string, mixed>  $payload
     */
    private function assertRemittanceQuoteMatches(array $validated, array $payload): void
    {
        $snapshot = is_array($payload['validated'] ?? null) ? $payload['validated'] : [];
        $pairs = [
            'corridor_id',
            'delivery_method',
            'recipient_name',
            'recipient_phone',
            'recipient_address',
            'payout_account',
            'payout_provider',
            'purpose',
            'currency',
        ];

        foreach ($pairs as $key) {
            $incoming = trim((string) ($validated[$key] ?? ''));
            $stored = trim((string) ($snapshot[$key] ?? ''));
            if ($incoming === '' && $stored === '') {
                continue;
            }
            if (strtoupper($incoming) !== strtoupper($stored)) {
                throw ValidationException::withMessages([
                    'quote_id' => ['The remittance details changed after quoting. Refresh the quote before submitting.'],
                ]);
            }
        }

        $incomingAmount = round((float) ($validated['amount'] ?? 0), 2);
        $storedAmount = round((float) ($snapshot['amount'] ?? 0), 2);
        if (abs($incomingAmount - $storedAmount) > 0.0001) {
            throw ValidationException::withMessages([
                'quote_id' => ['The quoted amount changed. Refresh the quote before submitting.'],
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $quote
     * @param  array<string, mixed>  $validated
     */
    private function upsertRemittanceBeneficiaryFromQuote(User $user, array $quote, array $validated): ?RemittanceBeneficiary
    {
        $requestedId = (int) ($validated['beneficiary_id'] ?? 0);
        $shouldSave = (bool) ($validated['save_beneficiary'] ?? false) || $requestedId > 0;
        if (! $shouldSave) {
            return null;
        }

        $recipient = is_array($quote['recipient'] ?? null) ? $quote['recipient'] : [];
        $corridor = is_array($quote['corridor'] ?? null) ? $quote['corridor'] : [];
        $deliveryMethod = is_array($quote['delivery_method'] ?? null) ? $quote['delivery_method'] : [];
        $payoutAccount = preg_replace('/\s+/', '', trim((string) ($recipient['payout_account'] ?? ''))) ?: '';
        $deliveryCode = strtoupper(trim((string) ($deliveryMethod['code'] ?? 'BANK_DEPOSIT')));
        $corridorId = strtolower(trim((string) ($corridor['id'] ?? '')));

        $item = null;
        if ($requestedId > 0) {
            $item = RemittanceBeneficiary::query()
                ->where('user_id', $user->id)
                ->where('id', $requestedId)
                ->first();
        }

        if (! $item instanceof RemittanceBeneficiary) {
            $item = RemittanceBeneficiary::query()
                ->where('user_id', $user->id)
                ->where('corridor_id', $corridorId)
                ->where('delivery_method', $deliveryCode)
                ->where('payout_account', $payoutAccount)
                ->first();
        }

        $payload = [
            'nickname' => trim((string) ($validated['beneficiary_nickname'] ?? '')) ?: null,
            'recipient_name' => trim((string) ($recipient['recipient_name'] ?? '')),
            'recipient_phone' => trim((string) ($recipient['recipient_phone'] ?? '')) ?: null,
            'recipient_address' => trim((string) ($recipient['recipient_address'] ?? '')) ?: null,
            'corridor_id' => $corridorId,
            'corridor_name' => trim((string) ($corridor['name'] ?? '')) ?: null,
            'corridor_country' => trim((string) ($corridor['country'] ?? '')) ?: null,
            'corridor_country_code' => strtoupper(trim((string) ($corridor['country_code'] ?? ''))) ?: null,
            'delivery_method' => $deliveryCode,
            'payout_currency' => strtoupper(trim((string) ($quote['quote']['payout_currency'] ?? $corridor['payout_currency'] ?? 'USD'))),
            'payout_account' => $payoutAccount,
            'payout_provider' => trim((string) ($recipient['payout_provider'] ?? '')) ?: null,
            'purpose' => trim((string) ($validated['purpose'] ?? '')) ?: null,
            'is_active' => true,
            'is_favorite' => (bool) ($validated['is_favorite'] ?? ($item?->is_favorite ?? false)),
            'last_used_at' => now(),
            'meta' => [
                'masked_payout_account' => $recipient['masked_payout_account'] ?? $this->maskRemittanceAccount($payoutAccount),
                'delivery_method_label' => $deliveryMethod['label'] ?? null,
            ],
        ];

        if ($item instanceof RemittanceBeneficiary) {
            $item->fill($payload)->save();
        } else {
            $item = RemittanceBeneficiary::query()->create(array_merge($payload, [
                'user_id' => $user->id,
            ]));
        }

        return $item->fresh();
    }

    private function markRemittanceQuoteUsed(?RemittanceQuote $quoteRecord, Transaction $tx): void
    {
        if (! $quoteRecord instanceof RemittanceQuote) {
            return;
        }

        $payload = is_array($quoteRecord->payload) ? $quoteRecord->payload : [];
        $payload['transaction_reference'] = $tx->tx_ref;
        $payload['transaction_id'] = $tx->id;

        $quoteRecord->forceFill([
            'status' => 'used',
            'used_at' => now(),
            'payload' => $payload,
        ])->save();
    }

    /**
     * @param  list<array<string, mixed>>  $timeline
     */
    private function syncRemittanceStatusLogs(Transaction $tx, array $timeline): void
    {
        RemittanceStatusLog::query()->where('transaction_id', $tx->id)->delete();

        foreach (array_values($timeline) as $index => $step) {
            $row = is_array($step) ? $step : [];
            RemittanceStatusLog::query()->create([
                'transaction_id' => $tx->id,
                'code' => trim((string) ($row['code'] ?? ('step_'.($index + 1)))) ?: ('step_'.($index + 1)),
                'label' => trim((string) ($row['label'] ?? 'Timeline Step')) ?: 'Timeline Step',
                'description' => trim((string) ($row['description'] ?? '')) ?: null,
                'state' => trim((string) ($row['state'] ?? 'todo')) ?: 'todo',
                'sort_order' => $index + 1,
                'actor' => 'system',
                'happened_at' => ! empty($row['at']) ? Carbon::parse((string) $row['at']) : null,
                'meta' => [],
            ]);
        }
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function timelineFromRemittanceLogs(Transaction $tx): array
    {
        $logs = RemittanceStatusLog::query()
            ->where('transaction_id', $tx->id)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        if ($logs->isEmpty()) {
            $meta = is_array($tx->meta) ? $tx->meta : [];

            return is_array($meta['timeline'] ?? null) ? array_values($meta['timeline']) : [];
        }

        return $logs
            ->map(fn (RemittanceStatusLog $log): array => [
                'code' => (string) $log->code,
                'label' => (string) $log->label,
                'description' => $log->description,
                'state' => (string) $log->state,
                'at' => optional($log->happened_at)?->toIso8601String(),
                'actor' => $log->actor,
            ])
            ->values()
            ->all();
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function serializeRemittanceStatusLogs(Transaction $tx): array
    {
        return RemittanceStatusLog::query()
            ->where('transaction_id', $tx->id)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get()
            ->map(fn (RemittanceStatusLog $log): array => [
                'code' => (string) $log->code,
                'label' => (string) $log->label,
                'description' => $log->description,
                'state' => (string) $log->state,
                'actor' => $log->actor,
                'happened_at' => optional($log->happened_at)?->toIso8601String(),
            ])
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $row
     * @return array<string, mixed>
     */
    private function attachRemittancePersistence(Transaction $tx, array $row): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];
        $beneficiaryId = (int) ($meta['beneficiary_id'] ?? 0);
        $beneficiary = $beneficiaryId > 0
            ? RemittanceBeneficiary::query()->where('user_id', $tx->user_id)->where('id', $beneficiaryId)->first()
            : null;
        $quoteId = trim((string) ($meta['quote_id'] ?? ''));
        $quote = $quoteId !== ''
            ? RemittanceQuote::query()->where('user_id', $tx->user_id)->where('quote_id', $quoteId)->first()
            : null;
        $timeline = $this->timelineFromRemittanceLogs($tx);
        $statusLogs = $this->serializeRemittanceStatusLogs($tx);

        $row['timeline'] = $timeline !== [] ? $timeline : ($row['timeline'] ?? []);
        $row['status_logs'] = $statusLogs;
        $row['quote_id'] = $quote?->quote_id ?: ($row['quote_id'] ?? null);
        $row['quote_expires_at'] = $quote?->expires_at?->toIso8601String();
        $row['saved_beneficiary'] = $beneficiary instanceof RemittanceBeneficiary
            ? $this->serializeRemittanceBeneficiary($beneficiary)
            : null;
        $row['status_text'] = match (strtolower((string) $tx->status)) {
            'pending_review' => 'Pending Review',
            'processing' => 'Partner Processing',
            'success' => 'Delivered',
            'returned' => 'Returned',
            'failed' => 'Failed',
            default => (string) ($row['status_text'] ?? 'Pending Review'),
        };

        return $row;
    }

    private function serializeRemittanceBeneficiary(RemittanceBeneficiary $item): array
    {
        $meta = is_array($item->meta) ? $item->meta : [];
        $nickname = trim((string) ($item->nickname ?? ''));
        $displayName = $nickname !== '' ? $nickname : (string) $item->recipient_name;

        return [
            'id' => $item->id,
            'display_name' => $displayName,
            'nickname' => $nickname !== '' ? $nickname : null,
            'recipient_name' => (string) $item->recipient_name,
            'recipient_phone' => $item->recipient_phone,
            'recipient_address' => $item->recipient_address,
            'corridor_id' => (string) $item->corridor_id,
            'corridor_name' => $item->corridor_name,
            'corridor_country' => $item->corridor_country,
            'corridor_country_code' => $item->corridor_country_code,
            'delivery_method' => (string) $item->delivery_method,
            'delivery_method_label' => $meta['delivery_method_label'] ?? (string) Str::of((string) $item->delivery_method)->replace('_', ' ')->title(),
            'payout_currency' => (string) $item->payout_currency,
            'payout_account' => (string) $item->payout_account,
            'masked_payout_account' => (string) ($meta['masked_payout_account'] ?? $this->maskRemittanceAccount((string) $item->payout_account)),
            'payout_provider' => $item->payout_provider,
            'purpose' => $item->purpose,
            'is_favorite' => (bool) $item->is_favorite,
            'last_used_at' => optional($item->last_used_at)?->toIso8601String(),
            'last_used_at_diff' => optional($item->last_used_at)?->diffForHumans(),
        ];
    }

    /**
     * @param  Collection<int, RemittanceBeneficiary>  $rows
     * @return list<array<string, mixed>>
     */
    private function serializeRemittanceBeneficiaryCollection(Collection $rows): array
    {
        return $rows
            ->map(fn (RemittanceBeneficiary $item): array => $this->serializeRemittanceBeneficiary($item))
            ->values()
            ->all();
    }

    public function loanEligibility(Request $request): JsonResponse
    {
        return response()->json([
            'eligibility' => $this->loanEligibilityPayload($request->user()),
        ]);
    }

    public function loanOffers(Request $request): JsonResponse
    {
        $eligibility = $this->loanEligibilityPayload($request->user());
        $activeCurrency = (string) ($eligibility['wallet_credit_preview_currency'] ?? $this->walletFlow->resolveCurrency($request->user()));
        $catalog = $this->loanOfferCatalog($request->user(), $activeCurrency, $eligibility);

        return response()->json([
            'offers' => $catalog->values(),
            'eligibility' => $eligibility,
        ]);
    }

    public function loanApply(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'offer_id' => ['required', 'string', 'max:80'],
            'amount' => ['nullable', 'numeric', 'min:0.01'],
            'tenure_months' => ['nullable', 'integer', 'min:1', 'max:36'],
            'purpose' => ['nullable', 'string', 'max:120'],
            'auto_pay' => ['nullable', 'boolean'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);

        $eligibility = $this->loanEligibilityPayload($user, isset($validated['currency']) ? (string) $validated['currency'] : null);
        if (! (bool) ($eligibility['eligible'] ?? false)) {
            throw ValidationException::withMessages([
                'loan' => [(string) ($eligibility['message'] ?? 'You are not eligible for a loan right now.')],
            ]);
        }

        if ($this->latestActiveLoan($user) instanceof Transaction) {
            throw ValidationException::withMessages([
                'loan' => ['You already have an active NyZen loan. Repay or settle it before taking another loan.'],
            ]);
        }

        $displayCurrency = isset($validated['currency']) ? (string) $validated['currency'] : null;
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $offers = $this->loanOfferCatalog($user, $activeCurrency, $eligibility);
        $offer = $offers->firstWhere('id', (string) $validated['offer_id']);
        if (! is_array($offer)) {
            throw ValidationException::withMessages([
                'offer_id' => ['The selected loan offer is unavailable.'],
            ]);
        }

        if (! (bool) ($offer['is_eligible'] ?? false)) {
            throw ValidationException::withMessages([
                'offer_id' => ['This loan offer is not available for your current eligibility score and limit.'],
            ]);
        }

        $principalBdt = round((float) ($validated['amount'] ?? $offer['amount']), 2);
        $minAmount = round((float) ($offer['min_amount'] ?? $offer['amount'] ?? 0), 2);
        $maxAmount = round((float) ($offer['max_amount'] ?? $offer['amount'] ?? 0), 2);
        $availableLimit = round((float) ($eligibility['available_limit'] ?? 0), 2);
        if ($principalBdt < $minAmount || $principalBdt > $maxAmount) {
            throw ValidationException::withMessages([
                'amount' => ["Loan amount must stay between {$minAmount} BDT and {$maxAmount} BDT for this offer."],
            ]);
        }
        if ($principalBdt > $availableLimit) {
            throw ValidationException::withMessages([
                'amount' => ["Your available NyZen loan limit is {$availableLimit} BDT."],
            ]);
        }

        $quote = $this->buildLoanApplicationQuote(
            $user,
            $offer,
            $principalBdt,
            isset($validated['tenure_months']) ? (int) $validated['tenure_months'] : null,
            $activeCurrency,
        );

        $wallet = $this->walletFlow->walletFor($user, (string) $quote['wallet_credit_currency']);
        $submittedAt = now();
        $timeline = $this->loanTimeline($submittedAt->toIso8601String(), (string) $quote['next_due_at']);

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'loan',
            'credit',
            (float) $quote['wallet_credit_amount'],
            0,
            (float) $quote['wallet_credit_amount'],
            'NyZen loan disbursement',
            [
                'offer_id' => $offer['id'],
                'offer_label' => $offer['label'],
                'product_code' => $offer['product_code'] ?? $offer['id'],
                'note' => $validated['note'] ?? null,
                'purpose' => $validated['purpose'] ?? ($offer['purpose'] ?? 'General purpose'),
                'auto_pay' => (bool) ($validated['auto_pay'] ?? true),
                'country_code' => 'BD',
                'processing_model' => 'instant_preapproved',
                'loan_status' => 'active',
                'score' => (int) ($eligibility['score'] ?? 0),
                'principal_bdt' => (float) $quote['principal_bdt'],
                'principal_currency' => 'BDT',
                'wallet_credit_amount' => (float) $quote['wallet_credit_amount'],
                'wallet_credit_currency' => (string) $quote['wallet_credit_currency'],
                'service_fee_bdt' => (float) $quote['service_fee_bdt'],
                'service_fee_currency' => 'BDT',
                'interest_rate' => (float) $quote['interest_rate'],
                'interest_rate_period' => 'monthly',
                'tenure_months' => (int) $quote['tenure_months'],
                'monthly_installment_bdt' => (float) $quote['monthly_installment_bdt'],
                'monthly_installment_currency' => 'BDT',
                'total_repayable_bdt' => (float) $quote['total_repayable_bdt'],
                'total_repayable_currency' => 'BDT',
                'remaining_balance_bdt' => (float) $quote['total_repayable_bdt'],
                'remaining_balance_currency' => 'BDT',
                'next_due_at' => (string) $quote['next_due_at'],
                'maturity_at' => (string) $quote['maturity_at'],
                'disbursement_timeline' => $timeline,
                'schedule' => $quote['schedule'],
                'source_currency' => 'BDT',
                'source_amount' => (float) $quote['principal_bdt'],
                'source_fee' => (float) $quote['service_fee_bdt'],
                'source_total_debit' => (float) $quote['total_repayable_bdt'],
                'payout_currency' => (string) $quote['wallet_credit_currency'],
                'payout_amount' => (float) $quote['wallet_credit_amount'],
                'recipient_gets' => (float) $quote['wallet_credit_amount'],
                'fx_rate' => (float) $quote['fx_rate'],
                'fx_label' => (string) $quote['fx_label'],
                'counterparty' => [
                    'type' => 'SYSTEM',
                    'name' => 'NyZen Loan',
                ],
            ],
            'active',
        );

        return response()->json([
            'loan' => $this->serializeTransaction($tx),
            'wallet' => [
                'new_balance' => $this->walletFlow->displayBalance($wallet->fresh(), (string) $quote['wallet_credit_currency']),
            ],
            'eligibility' => $this->loanEligibilityPayload($user->fresh(), (string) $quote['wallet_credit_currency']),
        ]);
    }

    public function loanRepay(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'loan_reference' => ['required', 'string', 'max:120'],
            'mode' => ['nullable', 'string', 'in:due,full'],
            'currency' => ['nullable', 'string', 'size:3'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);

        $loanReference = trim((string) $validated['loan_reference']);
        $loan = $user->transactions()
            ->where('type', 'loan')
            ->where(function ($builder) use ($loanReference): void {
                $builder->where('id', $loanReference)
                    ->orWhere('tx_ref', urldecode($loanReference));
            })
            ->firstOrFail();

        $result = $this->loanBilling->repayNow(
            $user,
            $loan,
            (string) ($validated['mode'] ?? 'due'),
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );

        /** @var Transaction|null $updatedLoan */
        $updatedLoan = $result['loan'] instanceof Transaction ? $result['loan'] : null;
        /** @var Transaction|null $repayment */
        $repayment = $result['repayment'] instanceof Transaction ? $result['repayment'] : null;
        $preview = is_array($result['preview'] ?? null) ? $result['preview'] : [];
        $wallet = $this->walletFlow->walletFor($user, isset($preview['source_currency']) ? (string) $preview['source_currency'] : null);

        return response()->json([
            'loan' => $updatedLoan instanceof Transaction ? $this->serializeTransaction($updatedLoan) : null,
            'repayment' => $repayment instanceof Transaction ? $this->serializeTransaction($repayment) : null,
            'preview' => $preview,
            'wallet' => [
                'new_balance' => $this->walletFlow->displayBalance($wallet->fresh(), (string) ($preview['source_currency'] ?? $wallet->currency)),
                'currency' => (string) ($preview['source_currency'] ?? $wallet->currency),
            ],
            'message' => (string) ($result['message'] ?? 'Loan repayment completed successfully.'),
        ]);
    }

    public function loanHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = Loan::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        $rows = $query->paginate($limit);
        $serialized = collect($rows->items())
            ->map(fn (Loan $loan) => $loan->transaction)
            ->filter(fn ($tx) => $tx instanceof Transaction)
            ->map(fn (Transaction $tx) => $this->serializeTransaction($tx))
            ->values();

        $stats = $serialized->reduce(function (array $carry, array $row): array {
            $carry['total']++;
            $status = strtolower((string) ($row['loan_status'] ?? $row['status'] ?? 'active'));
            if ($status === 'overdue') {
                $carry['overdue']++;
            } elseif ($status === 'paid') {
                $carry['paid']++;
            } elseif ($status === 'closed') {
                $carry['closed']++;
            } else {
                $carry['active']++;
            }

            return $carry;
        }, ['total' => 0, 'active' => 0, 'overdue' => 0, 'paid' => 0, 'closed' => 0]);

        return response()->json([
            'histories' => $serialized,
            'stats' => $stats,
            'active_loan_reference' => $this->latestActiveLoan($request->user())?->tx_ref,
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function loanDetails(Request $request, string $id): JsonResponse
    {
        $loanRecord = Loan::query()
            ->with(['transaction', 'repayments.transaction'])
            ->where('user_id', $request->user()->id)
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)
                    ->orWhere('reference', urldecode($id))
                    ->orWhereHas('transaction', function ($transactionBuilder) use ($id): void {
                        $transactionBuilder->where('tx_ref', urldecode($id));
                    });
            })
            ->firstOrFail();
        $loan = $loanRecord->transaction;
        if (! $loan instanceof Transaction) {
            abort(404);
        }

        $repayments = $loanRecord->repayments
            ->map(fn (LoanRepayment $repayment) => $repayment->transaction)
            ->filter(fn ($tx) => $tx instanceof Transaction)
            ->map(fn (Transaction $tx) => $this->serializeTransaction($tx))
            ->values();

        $duePreview = null;
        $fullPreview = null;
        try {
            $duePreview = $this->loanBilling->preview($loan, null, 'due');
        } catch (ValidationException) {
            $duePreview = null;
        }
        try {
            $fullPreview = $this->loanBilling->preview($loan, null, 'full');
        } catch (ValidationException) {
            $fullPreview = null;
        }

        return response()->json([
            'loan' => $this->serializeTransaction($loan),
            'repayments' => $repayments,
            'repayment_preview' => [
                'due' => $duePreview,
                'full' => $fullPreview,
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function loanEligibilityPayload(User $user, ?string $displayCurrency = null): array
    {
        $minimumTransactionVolumeBdt = 50000.0;
        $activeCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $wallet = $this->walletFlow->walletFor($user, $activeCurrency);
        $walletBalance = round($this->walletFlow->displayBalance($wallet, $activeCurrency), 2);
        $walletBalanceBdt = round($this->walletFlow->displayBalance($wallet, 'BDT'), 2);
        $kycStatus = KycSubmission::effectiveStatusForUser((int) $user->id);
        $countryCode = strtoupper(trim((string) ($user->country_code ?? '')));

        $missing = [];
        if (trim((string) ($user->name ?? '')) === '') {
            $missing[] = 'full_name';
        }
        if (trim((string) ($user->email ?? '')) === '') {
            $missing[] = 'email';
        }
        if (trim((string) ($user->address ?? '')) === '') {
            $missing[] = 'address';
        }
        if (trim((string) ($user->city ?? '')) === '') {
            $missing[] = 'city';
        }
        if (trim((string) ($user->zip ?? '')) === '') {
            $missing[] = 'postal_code';
        }
        if ($countryCode === '') {
            $missing[] = 'country';
        }

        $kycApproved = KycSubmission::isApprovedStatus($kycStatus);
        $profileReady = $missing === [];
        $isBangladesh = $countryCode === 'BD';
        $successfulTransactions = $user->transactions()
            ->whereIn('status', ['success', 'completed', 'active'])
            ->whereNotIn('type', ['loan', 'loan_repayment'])
            ->count();
        $successfulTransactionVolumeBdt = round(
            $user->transactions()
                ->whereIn('status', ['success', 'completed', 'active'])
                ->whereNotIn('type', ['loan', 'loan_repayment'])
                ->get(['amount', 'net_amount', 'currency'])
                ->sum(function (Transaction $transaction): float {
                    $baseAmount = (float) ($transaction->net_amount ?? 0);
                    if ($baseAmount <= 0) {
                        $baseAmount = (float) ($transaction->amount ?? 0);
                    }

                    $currency = strtoupper(trim((string) ($transaction->currency ?? 'BDT'))) ?: 'BDT';

                    return abs($this->walletFlow->convertAmount($baseAmount, $currency, 'BDT'));
                }),
            2,
        );
        $meetsTransactionVolumeRequirement = $successfulTransactionVolumeBdt >= $minimumTransactionVolumeBdt;
        $accountAgeDays = (int) (optional($user->created_at)?->diffInDays(now()) ?? 0);
        $score = 420;
        if ($kycApproved) {
            $score += 220;
        }
        if ($profileReady) {
            $score += 120;
        }
        if ($walletBalanceBdt >= 1000) {
            $score += 40;
        }
        if ($walletBalanceBdt >= 5000) {
            $score += 80;
        }
        if ($walletBalanceBdt >= 20000) {
            $score += 60;
        }
        $score += min(120, $successfulTransactions * 12);
        if ($accountAgeDays >= 30) {
            $score += 30;
        }
        if ($accountAgeDays >= 90) {
            $score += 40;
        }
        $score = max(420, min(900, $score));

        $activeLoan = $this->latestActiveLoan($user);
        $hasActiveLoan = $activeLoan instanceof Transaction;
        $availableLimitBdt = 0.0;
        if ($kycApproved && $profileReady && $isBangladesh && ! $hasActiveLoan && $meetsTransactionVolumeRequirement) {
            $walletDrivenLimit = max(4000, min(35000, $walletBalanceBdt * 1.35));
            $activityDrivenLimit = min(15000, $successfulTransactions * 350);
            $scoreDrivenLimit = max(3000, ($score - 400) * 45);
            $availableLimitBdt = round(min(50000, max(5000, ($walletDrivenLimit * 0.55) + ($activityDrivenLimit * 0.2) + ($scoreDrivenLimit * 0.25))), 2);
        }

        $recommendedTenure = $score >= 780 ? 9 : ($score >= 700 ? 6 : 3);
        $walletCreditPreview = round($this->walletFlow->convertAmount($availableLimitBdt, 'BDT', $activeCurrency), 2);

        $eligible = $kycApproved
            && $profileReady
            && $isBangladesh
            && ! $hasActiveLoan
            && $meetsTransactionVolumeRequirement
            && $availableLimitBdt >= 5000;
        $nextAction = $eligible
            ? 'view_offers'
            : (! $isBangladesh
                ? 'unsupported_country'
                : (! $kycApproved
                    ? 'complete_kyc'
                    : ($hasActiveLoan
                        ? 'view_active_loan'
                        : (! $profileReady
                            ? 'complete_profile'
                            : 'increase_transaction_volume'))));

        $message = $eligible
            ? 'You are pre-approved for Bangladesh-only NyZen credit offers.'
            : (! $isBangladesh
                ? 'NyZen loans are currently available for Bangladesh-based users only.'
                : (! $kycApproved
                    ? 'Complete your main NyZen KYC before applying for a loan.'
                    : ($hasActiveLoan
                        ? 'You already have an active NyZen loan. Track the current repayment schedule before requesting another one.'
                        : (! $profileReady
                            ? 'Complete the remaining profile details before applying for a loan.'
                            : "Reach at least {$minimumTransactionVolumeBdt} BDT in successful NyZen transactions to unlock loan offers."))));

        return [
            'eligible' => $eligible,
            'country_code' => 'BD',
            'country_name' => 'Bangladesh',
            'kyc_status' => strtoupper($kycStatus),
            'profile_ready' => $profileReady,
            'missing_fields' => $missing,
            'has_active_loan' => $hasActiveLoan,
            'active_loan' => $activeLoan instanceof Transaction ? $this->serializeTransaction($activeLoan) : null,
            'available_limit' => $availableLimitBdt,
            'available_limit_currency' => 'BDT',
            'wallet_credit_preview_amount' => $walletCreditPreview,
            'wallet_credit_preview_currency' => $activeCurrency,
            'wallet_balance' => $walletBalance,
            'wallet_balance_currency' => $activeCurrency,
            'wallet_balance_bdt' => $walletBalanceBdt,
            'successful_transaction_volume_bdt' => $successfulTransactionVolumeBdt,
            'minimum_transaction_volume_bdt' => $minimumTransactionVolumeBdt,
            'meets_transaction_volume_requirement' => $meetsTransactionVolumeRequirement,
            'score' => $score,
            'recommended_tenure_months' => $recommendedTenure,
            'max_amount' => $availableLimitBdt,
            'max_amount_currency' => 'BDT',
            'next_action' => $nextAction,
            'message' => $message,
            'tips' => [
                "Complete at least {$minimumTransactionVolumeBdt} BDT in successful wallet activity to unlock the first loan band.",
                'Keep wallet activity regular to improve future loan limits.',
                'Repay the next due amount on time to unlock larger offers.',
                'Maintain your main NyZen profile and KYC details.',
            ],
        ];
    }

    private function latestActiveLoan(User $user): ?Transaction
    {
        return Loan::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->whereIn('status', ['active', 'overdue'])
            ->latest('id')
            ->first()
            ?->transaction;
    }

    /**
     * @return \Illuminate\Support\Collection<int, array<string, mixed>>
     */
    private function loanOfferCatalog(User $user, string $displayCurrency, ?array $eligibility = null): Collection
    {
        $eligibility ??= [
            'available_limit' => 0,
            'score' => 0,
            'eligible' => false,
        ];

        $catalog = $this->catalogItems('loan', 'offer')
            ->map(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];

                return [
                    'id' => (string) ($item->code ?: ('loan-'.$item->id)),
                    'label' => (string) $item->title,
                    'subtitle' => (string) ($item->subtitle ?? ($meta['subtitle'] ?? '')),
                    'product_code' => (string) ($meta['product_code'] ?? ($item->code ?: ('loan-'.$item->id))),
                    'amount' => (float) ($meta['amount'] ?? $meta['amount_bdt'] ?? 0),
                    'min_amount' => (float) ($meta['min_amount'] ?? $meta['amount'] ?? $meta['amount_bdt'] ?? 0),
                    'max_amount' => (float) ($meta['max_amount'] ?? $meta['amount'] ?? $meta['amount_bdt'] ?? 0),
                    'tenure_months' => (int) ($meta['tenure_months'] ?? max(1, round(((int) ($meta['duration_days'] ?? 30)) / 30))),
                    'service_fee' => (float) ($meta['service_fee_bdt'] ?? $meta['service_fee'] ?? 0),
                    'interest_rate' => (float) ($meta['interest_rate'] ?? 0),
                    'recommended' => (bool) ($meta['recommended'] ?? false),
                    'min_score' => (int) ($meta['min_score'] ?? 0),
                    'purpose' => (string) ($meta['purpose'] ?? 'General purpose'),
                ];
            })
            ->filter(fn (array $item): bool => $item['amount'] > 0 && $item['tenure_months'] > 0);

        if ($catalog->isEmpty()) {
            $catalog = collect($this->defaultLoanOffers());
        }

        return $catalog
            ->map(function (array $offer) use ($user, $displayCurrency, $eligibility): array {
                $quote = $this->buildLoanApplicationQuote(
                    $user,
                    $offer,
                    (float) $offer['amount'],
                    (int) $offer['tenure_months'],
                    $displayCurrency,
                );
                $minScore = max((int) ($offer['min_score'] ?? 0), 620);
                $availableLimit = (float) ($eligibility['available_limit'] ?? 0);
                $isEligible = (bool) ($eligibility['eligible'] ?? false)
                    && $availableLimit >= (float) $offer['min_amount']
                    && (int) ($eligibility['score'] ?? 0) >= $minScore;

                return [
                    'id' => (string) $offer['id'],
                    'label' => (string) $offer['label'],
                    'title' => (string) $offer['label'],
                    'subtitle' => (string) ($offer['subtitle'] ?? ''),
                    'product_code' => (string) ($offer['product_code'] ?? $offer['id']),
                    'amount' => (float) $quote['principal_bdt'],
                    'currency' => 'BDT',
                    'min_amount' => (float) ($offer['min_amount'] ?? $quote['principal_bdt']),
                    'max_amount' => (float) ($offer['max_amount'] ?? $quote['principal_bdt']),
                    'tenure_months' => (int) $quote['tenure_months'],
                    'service_fee' => (float) $quote['service_fee_bdt'],
                    'service_fee_currency' => 'BDT',
                    'interest_rate' => (float) $quote['interest_rate'],
                    'monthly_installment' => (float) $quote['monthly_installment_bdt'],
                    'monthly_installment_currency' => 'BDT',
                    'total_repayable' => (float) $quote['total_repayable_bdt'],
                    'total_repayable_currency' => 'BDT',
                    'wallet_credit_amount' => (float) $quote['wallet_credit_amount'],
                    'wallet_credit_currency' => (string) $quote['wallet_credit_currency'],
                    'fx_rate' => (float) $quote['fx_rate'],
                    'fx_label' => (string) $quote['fx_label'],
                    'recommended' => (bool) ($offer['recommended'] ?? false),
                    'min_score' => $minScore,
                    'is_eligible' => $isEligible,
                    'purpose' => (string) ($offer['purpose'] ?? 'General purpose'),
                ];
            })
            ->sortByDesc(fn (array $offer): int => ($offer['recommended'] ? 1000 : 0) + ($offer['is_eligible'] ? 500 : 0) + ((int) $offer['tenure_months'] * -1))
            ->values();
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function defaultLoanOffers(): array
    {
        return [
            [
                'id' => 'loan_salary_advance_3m',
                'label' => 'Salary Advance',
                'subtitle' => 'Short-term support for salaried users in Bangladesh.',
                'product_code' => 'salary_advance',
                'amount' => 10000,
                'min_amount' => 5000,
                'max_amount' => 10000,
                'tenure_months' => 3,
                'service_fee' => 180,
                'interest_rate' => 1.8,
                'recommended' => true,
                'min_score' => 640,
                'purpose' => 'Salary advance',
            ],
            [
                'id' => 'loan_instant_cash_6m',
                'label' => 'Instant Cash',
                'subtitle' => 'General cash support with balanced monthly installments.',
                'product_code' => 'instant_cash',
                'amount' => 20000,
                'min_amount' => 10000,
                'max_amount' => 20000,
                'tenure_months' => 6,
                'service_fee' => 420,
                'interest_rate' => 2.1,
                'recommended' => true,
                'min_score' => 690,
                'purpose' => 'General purpose',
            ],
            [
                'id' => 'loan_flexi_support_9m',
                'label' => 'Flexi Support',
                'subtitle' => 'Longer repayment window for larger Bangladesh-only disbursements.',
                'product_code' => 'flexi_support',
                'amount' => 35000,
                'min_amount' => 15000,
                'max_amount' => 35000,
                'tenure_months' => 9,
                'service_fee' => 780,
                'interest_rate' => 2.35,
                'recommended' => false,
                'min_score' => 750,
                'purpose' => 'Family support',
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $offer
     * @return array<string, mixed>
     */
    private function buildLoanApplicationQuote(
        User $user,
        array $offer,
        float $principalBdt,
        ?int $tenureMonths = null,
        ?string $displayCurrency = null,
    ): array {
        $resolvedTenure = max(1, (int) ($tenureMonths ?? $offer['tenure_months'] ?? 6));
        $interestRate = round((float) ($offer['interest_rate'] ?? 0), 2);
        $serviceFeeBdt = round((float) ($offer['service_fee'] ?? 0), 2);
        $totalInterestBdt = round($principalBdt * ($interestRate / 100) * $resolvedTenure, 2);
        $totalRepayableBdt = round($principalBdt + $serviceFeeBdt + $totalInterestBdt, 2);
        $monthlyInstallmentBdt = round($totalRepayableBdt / $resolvedTenure, 2);
        $walletCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $walletCreditAmount = round($this->walletFlow->convertAmount($principalBdt, 'BDT', $walletCurrency), 2);
        $fxRate = round($this->walletFlow->convertAmount(1, $walletCurrency, 'BDT'), 4);
        $nextDueAt = now()->addMonth()->startOfDay()->toIso8601String();
        $maturityAt = now()->addMonths($resolvedTenure)->startOfDay()->toIso8601String();

        return [
            'principal_bdt' => round($principalBdt, 2),
            'wallet_credit_amount' => $walletCreditAmount,
            'wallet_credit_currency' => $walletCurrency,
            'service_fee_bdt' => $serviceFeeBdt,
            'interest_rate' => $interestRate,
            'tenure_months' => $resolvedTenure,
            'monthly_installment_bdt' => $monthlyInstallmentBdt,
            'total_repayable_bdt' => $totalRepayableBdt,
            'fx_rate' => $fxRate,
            'fx_label' => "1 {$walletCurrency} = {$fxRate} BDT",
            'next_due_at' => $nextDueAt,
            'maturity_at' => $maturityAt,
            'schedule' => $this->loanSchedule(
                round($principalBdt, 2),
                $serviceFeeBdt,
                $interestRate,
                $resolvedTenure,
            ),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function loanSchedule(
        float $principalBdt,
        float $serviceFeeBdt,
        float $interestRate,
        int $tenureMonths,
    ): array {
        $totalInterestBdt = round($principalBdt * ($interestRate / 100) * $tenureMonths, 2);
        $principalPart = round($principalBdt / $tenureMonths, 2);
        $interestPart = round($totalInterestBdt / $tenureMonths, 2);
        $serviceFeePart = round($serviceFeeBdt / $tenureMonths, 2);

        return collect(range(1, $tenureMonths))
            ->map(function (int $month) use ($principalPart, $interestPart, $serviceFeePart): array {
                $dueAt = now()->addMonths($month)->startOfDay()->toIso8601String();
                $installmentTotal = round($principalPart + $interestPart + $serviceFeePart, 2);

                return [
                    'installment' => $month,
                    'due_at' => $dueAt,
                    'principal_bdt' => $principalPart,
                    'interest_bdt' => $interestPart,
                    'service_fee_bdt' => $serviceFeePart,
                    'total_due_bdt' => $installmentTotal,
                    'status' => 'upcoming',
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function loanTimeline(string $disbursedAt, string $nextDueAt): array
    {
        return [
            [
                'code' => 'submitted',
                'label' => 'Application Submitted',
                'description' => 'Your NyZen loan application passed the automated eligibility checks.',
                'at' => $disbursedAt,
                'state' => 'done',
            ],
            [
                'code' => 'approved',
                'label' => 'Approved',
                'description' => 'The loan was approved against your current Bangladesh credit profile.',
                'at' => $disbursedAt,
                'state' => 'done',
            ],
            [
                'code' => 'disbursed',
                'label' => 'Wallet Credited',
                'description' => 'The approved loan principal was credited to your active NyZen wallet.',
                'at' => $disbursedAt,
                'state' => 'done',
            ],
            [
                'code' => 'repayment',
                'label' => 'Repayment Active',
                'description' => 'Your first repayment will be due on the next scheduled billing date.',
                'at' => $nextDueAt,
                'state' => 'active',
            ],
        ];
    }

    public function savingsCreate(): JsonResponse
    {
        $catalog = $this->catalogItems('savings', 'plan')
            ->map(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];

                return [
                    'id' => (string) ($item->code ?: ('save-'.$item->id)),
                    'title' => $item->title,
                    'min_amount' => (float) ($meta['min_amount'] ?? 0),
                ];
            })
            ->values();

        if ($catalog->isNotEmpty()) {
            return response()->json([
                'plans' => $catalog,
            ]);
        }

        return response()->json([
            'plans' => [
                ['id' => 'save-1', 'title' => 'Weekly Saver', 'min_amount' => 5],
                ['id' => 'save-2', 'title' => 'Monthly Saver', 'min_amount' => 20],
            ],
        ]);
    }

    public function savingsStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'plan_id' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return $this->debitWalletOperation($request, 'savings', $validated, [
            'plan_id' => $validated['plan_id'] ?? null,
        ], 'plan', 'savings-'.now()->timestamp);
    }

    public function savingsHistory(Request $request): JsonResponse
    {
        return $this->historyByType($request, 'savings', 'histories');
    }

    public function savingsDetails(Request $request, string $id): JsonResponse
    {
        return $this->detailsByType($request, 'savings', $id, 'plan');
    }

    public function investmentPlan(): JsonResponse
    {
        $catalog = $this->catalogItems('investment', 'plan')
            ->map(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];

                return [
                    'id' => (string) ($item->code ?: ('inv-'.$item->id)),
                    'title' => $item->title,
                    'min_amount' => (float) ($meta['min_amount'] ?? 0),
                    'apy' => (float) ($meta['apy'] ?? 0),
                ];
            })
            ->values();

        if ($catalog->isNotEmpty()) {
            return response()->json([
                'plans' => $catalog,
            ]);
        }

        return response()->json([
            'plans' => [
                ['id' => 'inv-1', 'title' => 'Stable Growth', 'min_amount' => 50, 'apy' => 6.2],
                ['id' => 'inv-2', 'title' => 'Balanced Income', 'min_amount' => 100, 'apy' => 8.1],
            ],
        ]);
    }

    public function investmentStore(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'plan_id' => ['nullable', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return $this->debitWalletOperation($request, 'investment', $validated, [
            'plan_id' => $validated['plan_id'] ?? null,
        ], 'investment', 'investment-'.now()->timestamp);
    }

    public function investmentShow(Request $request, string $id): JsonResponse
    {
        return $this->detailsByType($request, 'investment', $id, 'investment');
    }

    public function investmentDetails(Request $request, string $id): JsonResponse
    {
        return $this->detailsByType($request, 'investment', $id, 'investment');
    }

    public function investmentHistory(Request $request): JsonResponse
    {
        return $this->historyByType($request, 'investment', 'investments');
    }

    /**
     * @param  array<string, mixed>  $validated
     * @param  array<string, mixed>  $meta
     */
    private function debitWalletOperation(
        Request $request,
        string $type,
        array $validated,
        array $meta,
        string $resultKey,
        string $resultId,
    ): JsonResponse {
        $user = $request->user();
        $this->assertPin((string) $user->transaction_pin, (string) $validated['pin']);
        $wallet = $this->walletFlow->walletFor($user);
        $amount = round((float) $validated['amount'], 2);

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            $type,
            'debit',
            $amount,
            0,
            -$amount,
            $validated['note'] ?? ucfirst(str_replace('_', ' ', $type)),
            array_merge($meta, [
                'note' => $validated['note'] ?? null,
            ]),
        );

        return response()->json([
            'wallet' => [
                $resultKey => [
                    'id' => $resultId,
                    'reference' => $tx->tx_ref,
                    'amount' => (float) $tx->amount,
                    'fee' => (float) $tx->fee,
                    'net_amount' => (float) $tx->net_amount,
                    'status' => strtoupper((string) $tx->status),
                    'created_at' => optional($tx->created_at)?->toIso8601String(),
                ],
                'transaction' => $this->serializeTransaction($tx),
                'new_balance' => (float) $wallet->fresh()->balance,
            ],
            'receipt' => [
                'verification_hash' => hash('sha256', $tx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    private function historyByType(Request $request, string $type, string $key): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = $this->operationalQueryForType($request->user(), $type);

        if ($query !== null) {
            if (! empty($validated['status'])) {
                $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
            }
            $rows = $query->paginate($limit);

            return response()->json([
                $key => collect($rows->items())
                    ->map(fn ($row) => $this->serializeOperationalModuleRow($type, $row))
                    ->filter(fn ($item) => is_array($item))
                    ->values(),
                'pagination' => [
                    'current_page' => $rows->currentPage(),
                    'last_page' => $rows->lastPage(),
                    'total' => $rows->total(),
                    'per_page' => $rows->perPage(),
                ],
            ]);
        }

        $transactionQuery = $request->user()->transactions()
            ->where('type', $type)
            ->latest('id');
        if (! empty($validated['status'])) {
            $transactionQuery->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        $rows = $transactionQuery->paginate($limit);

        return response()->json([
            $key => collect($rows->items())->map(fn (Transaction $tx) => $this->serializeTransaction($tx))->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    private function detailsByType(Request $request, string $type, string $id, string $key): JsonResponse
    {
        $query = $this->operationalQueryForType($request->user(), $type);
        if ($query !== null) {
            $record = $query
                ->where(function ($builder) use ($id): void {
                    $builder->where('id', $id)
                        ->orWhere('reference', urldecode($id))
                        ->orWhereHas('transaction', function ($transactionBuilder) use ($id): void {
                            $transactionBuilder->where('tx_ref', urldecode($id));
                        });
                })
                ->firstOrFail();

            $tx = $record->transaction;

            return response()->json([
                $key => $this->serializeOperationalModuleRow($type, $record) ?? ($tx instanceof Transaction ? $this->serializeTransaction($tx) : abort(404)),
            ]);
        }

        $tx = $request->user()->transactions()
            ->where('type', $type)
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)
                    ->orWhere('tx_ref', urldecode($id));
            })
            ->firstOrFail();

        return response()->json([
            $key => $this->serializeTransaction($tx),
        ]);
    }

    private function operationalQueryForType(User $user, string $type)
    {
        $modelClass = $this->operationalModelClassForType($type);
        if ($modelClass === null) {
            return null;
        }

        return $modelClass::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->latest('id');
    }

    private function operationalModelClassForType(string $type): ?string
    {
        return match ($type) {
            'airtime' => AirtimeTopup::class,
            'mfs' => MfsTransfer::class,
            'loan' => Loan::class,
            'loan_repayment' => LoanRepayment::class,
            'education_fee' => EducationFeePayment::class,
            'microfinance' => MicrofinancePayment::class,
            'donation' => DonationPayment::class,
            default => null,
        };
    }

    private function serializeOperationalModuleRow(string $type, mixed $row): ?array
    {
        return match ($type) {
            'education_fee' => $row instanceof EducationFeePayment ? $this->serializeEducationFeePaymentRecord($row) : null,
            'microfinance' => $row instanceof MicrofinancePayment ? $this->serializeMicrofinancePaymentRecord($row) : null,
            'donation' => $row instanceof DonationPayment ? $this->serializeDonationPaymentRecord($row) : null,
            default => $row?->transaction instanceof Transaction ? $this->serializeTransaction($row->transaction) : null,
        };
    }

    private function assertPin(string $hashedPin, string $pin): void
    {
        if ($hashedPin === '') {
            return;
        }

        if ($pin === '' || ! Hash::check($pin, $hashedPin)) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction pin.'],
            ]);
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeEducationFeePaymentRecord(EducationFeePayment $row): array
    {
        $tx = $row->transaction;
        $base = $tx instanceof Transaction ? $this->serializeTransaction($tx) : [
            'id' => $row->id,
            'reference' => $row->reference,
            'trx' => $row->reference,
            'status' => $row->status,
            'status_text' => (string) Str::of((string) $row->status)->replace(['_', '-'], ' ')->title(),
            'created_at' => optional($row->created_at)?->toIso8601String(),
            'created_at_diff' => optional($row->created_at)?->diffForHumans(),
        ];
        $meta = is_array($row->meta) ? $row->meta : [];

        return array_merge($base, [
            'education_fee_id' => 'education-'.$row->id,
            'amount' => (float) $row->payout_amount,
            'wallet_debit_amount' => (float) $row->source_total_debit,
            'wallet_debit_currency' => $row->source_currency,
            'charge' => (float) $row->source_fee,
            'institution' => $row->institution_name,
            'institution_id' => $row->institution_id,
            'student_id' => $row->student_identifier,
            'student_name' => $row->student_name,
            'fee_type' => $row->fee_type,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'payout_currency' => $row->payout_currency,
            'payout_amount' => (float) $row->payout_amount,
            'recipient_gets' => (float) $row->payout_amount,
            'fx_rate' => isset($row->fx_rate_to_payout) ? (float) $row->fx_rate_to_payout : ($base['fx_rate'] ?? null),
            'fx_label' => $meta['fx_label'] ?? ($base['fx_label'] ?? null),
            'timeline' => $row->timeline ?? ($base['timeline'] ?? []),
            'settlement_eta' => $meta['settlement_eta'] ?? ($base['settlement_eta'] ?? null),
            'reference' => $row->reference,
            'trx' => $row->reference,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeMicrofinancePaymentRecord(MicrofinancePayment $row): array
    {
        $tx = $row->transaction;
        $base = $tx instanceof Transaction ? $this->serializeTransaction($tx) : [
            'id' => $row->id,
            'reference' => $row->reference,
            'trx' => $row->reference,
            'status' => $row->status,
            'status_text' => (string) Str::of((string) $row->status)->replace(['_', '-'], ' ')->title(),
            'created_at' => optional($row->created_at)?->toIso8601String(),
            'created_at_diff' => optional($row->created_at)?->diffForHumans(),
        ];
        $meta = is_array($row->meta) ? $row->meta : [];

        return array_merge($base, [
            'micro_finance_id' => 'microfinance-'.$row->id,
            'amount' => (float) $row->payout_amount,
            'wallet_debit_amount' => (float) $row->source_total_debit,
            'wallet_debit_currency' => $row->source_currency,
            'charge' => (float) $row->source_fee,
            'provider' => $row->institution_name,
            'provider_name' => $row->institution_name,
            'provider_id' => $row->institution_id,
            'member_id' => $row->member_identifier,
            'member_name' => $row->member_name,
            'mobile_number' => $row->registered_mobile,
            'branch_name' => $row->branch_name,
            'payment_type' => $meta['payment_type'] ?? ($base['payment_type'] ?? null),
            'payment_type_label' => $meta['payment_type_label'] ?? ($base['payment_type_label'] ?? null),
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'payout_currency' => $row->payout_currency,
            'payout_amount' => (float) $row->payout_amount,
            'recipient_gets' => (float) $row->payout_amount,
            'fx_rate' => isset($row->fx_rate_to_payout) ? (float) $row->fx_rate_to_payout : ($base['fx_rate'] ?? null),
            'fx_label' => $meta['fx_label'] ?? ($base['fx_label'] ?? null),
            'timeline' => $row->timeline ?? ($base['timeline'] ?? []),
            'settlement_eta' => $meta['settlement_eta'] ?? ($base['settlement_eta'] ?? null),
            'reference' => $row->reference,
            'trx' => $row->reference,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeDonationPaymentRecord(DonationPayment $row): array
    {
        $tx = $row->transaction;
        $base = $tx instanceof Transaction ? $this->serializeDonationTransaction($tx) : [
            'id' => $row->id,
            'reference' => $row->reference,
            'trx' => $row->reference,
            'status' => $row->status,
            'status_text' => (string) Str::of((string) $row->status)->replace(['_', '-'], ' ')->title(),
            'created_at' => optional($row->created_at)?->toIso8601String(),
            'created_at_diff' => optional($row->created_at)?->diffForHumans(),
            'timeline' => $row->timeline ?? [],
        ];
        $meta = is_array($row->meta) ? $row->meta : [];

        return array_merge($base, [
            'campaign_id' => $row->campaign_id,
            'campaign_name' => $row->campaign_name,
            'cause' => $row->cause,
            'donor_name' => $row->donor_name,
            'donor_email' => $row->donor_email,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'campaign_currency' => $row->campaign_currency,
            'payout_currency' => $meta['payout_currency'] ?? $row->campaign_currency,
            'campaign_amount' => (float) $row->campaign_amount,
            'payout_amount' => (float) $row->campaign_amount,
            'recipient_gets' => (float) $row->campaign_amount,
            'fx_rate' => isset($row->fx_rate_to_campaign) ? (float) $row->fx_rate_to_campaign : ($base['fx_rate'] ?? null),
            'fx_label' => $meta['fx_label'] ?? ($base['fx_label'] ?? null),
            'timeline' => $row->timeline ?? ($base['timeline'] ?? []),
            'settlement_eta' => $meta['settlement_eta'] ?? ($base['settlement_eta'] ?? 'Committed instantly'),
            'campaign_focus' => $meta['campaign_focus'] ?? ($base['campaign_focus'] ?? null),
            'campaign_summary' => $meta['campaign_summary'] ?? ($base['campaign_summary'] ?? null),
            'campaign_target_amount' => $meta['campaign_target_amount'] ?? ($base['campaign_target_amount'] ?? null),
            'campaign_raised_amount' => $meta['campaign_raised_amount_after'] ?? $meta['campaign_raised_amount_before'] ?? ($base['campaign_raised_amount'] ?? null),
            'campaign_progress_percentage' => $meta['campaign_progress_percentage_after'] ?? $meta['campaign_progress_percentage_before'] ?? ($base['campaign_progress_percentage'] ?? null),
            'organization_name' => $meta['organization_name'] ?? ($base['organization_name'] ?? null),
            'impact_count' => $meta['impact_count'] ?? ($base['impact_count'] ?? 0),
            'impact_unit' => $meta['impact_unit'] ?? ($base['impact_unit'] ?? null),
            'impact_summary' => $meta['impact_summary'] ?? ($base['impact_summary'] ?? null),
            'reference' => $row->reference,
            'trx' => $row->reference,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeTransaction(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];
        $statusText = (string) Str::of((string) $tx->status)->replace(['_', '-'], ' ')->title();
        $detailsParts = array_values(array_filter([
            $meta['offer_label'] ?? null,
            $meta['institution'] ?? null,
            $meta['provider_name'] ?? $meta['provider'] ?? null,
            $meta['fee_type'] ?? null,
            $meta['payment_type'] ?? null,
            $meta['student_id'] ?? null,
            $meta['member_id'] ?? null,
            $meta['corridor_country'] ?? null,
            $meta['recipient_name'] ?? null,
            $meta['delivery_method_label'] ?? null,
            data_get($meta, 'counterparty.name'),
        ], static fn ($value): bool => is_string($value) && trim($value) !== ''));
        $details = implode(' | ', $detailsParts);
        $title = (string) Str::of((string) $tx->type)->replace(['_', '-'], ' ')->title();
        $sourceCurrency = (string) ($meta['source_currency'] ?? $tx->currency);
        $payoutCurrency = (string) ($meta['payout_currency'] ?? $tx->currency);
        $sourceAmount = round((float) ($meta['source_amount'] ?? $tx->amount), 2);
        $sourceFee = round((float) ($meta['source_fee'] ?? $tx->fee), 2);
        $sourceTotalDebit = round((float) ($meta['source_total_debit'] ?? abs((float) $tx->net_amount)), 2);
        $recipientGets = round((float) ($meta['recipient_gets'] ?? $meta['payout_amount'] ?? $tx->amount), 2);
        $schedule = is_array($meta['schedule'] ?? null) ? array_values((array) $meta['schedule']) : [];
        $loanSchedule = collect($schedule)
            ->map(function ($row): array {
                $item = is_array($row) ? $row : [];
                $totalDue = round((float) ($item['total_due_bdt'] ?? 0), 2);
                $paidAmount = round((float) ($item['paid_amount_bdt'] ?? 0), 2);
                $remainingDue = round(max(0, $totalDue - $paidAmount), 2);
                $dueAt = trim((string) ($item['due_at'] ?? ''));

                if ($remainingDue <= 0) {
                    $status = 'paid';
                } elseif ($dueAt !== '') {
                    try {
                        $dueDate = Carbon::parse($dueAt)->startOfDay();
                        if ($dueDate->lt(now()->startOfDay())) {
                            $status = 'overdue';
                        } elseif ($dueDate->lte(now()->startOfDay())) {
                            $status = 'due';
                        } else {
                            $status = 'upcoming';
                        }
                    } catch (\Throwable) {
                        $status = 'upcoming';
                    }
                } else {
                    $status = 'upcoming';
                }

                $item['status'] = $status;
                $item['paid_amount_bdt'] = $paidAmount;
                $item['remaining_due_bdt'] = $remainingDue;

                return $item;
            })
            ->values();
        $nextInstallment = $loanSchedule->first(fn (array $item): bool => (float) ($item['remaining_due_bdt'] ?? 0) > 0);
        $overdueAmountBdt = round($loanSchedule
            ->filter(fn (array $item): bool => (string) ($item['status'] ?? '') === 'overdue')
            ->sum(fn (array $item): float => (float) ($item['remaining_due_bdt'] ?? 0)), 2);
        $nextDueAmountBdt = round((float) ($nextInstallment['remaining_due_bdt'] ?? 0), 2);
        $repaidInstallments = $loanSchedule->filter(fn (array $item): bool => (string) ($item['status'] ?? '') === 'paid')->count();
        $timeline = is_array($meta['timeline'] ?? null)
            ? $meta['timeline']
            : (is_array($meta['disbursement_timeline'] ?? null) ? $meta['disbursement_timeline'] : []);

        return [
            'id' => $tx->id,
            'reference' => $tx->tx_ref,
            'trx' => $tx->tx_ref,
            'trx_type' => strtolower((string) $tx->direction) === 'debit' ? '-' : '+',
            'direction' => $tx->direction,
            'amount' => (float) $tx->amount,
            'fee' => (float) $tx->fee,
            'net_amount' => (float) $tx->net_amount,
            'charge' => (float) $tx->fee,
            'total_amount' => $sourceTotalDebit,
            'final_amount' => $recipientGets,
            'currency' => (string) $tx->currency,
            'type' => $tx->type,
            'status' => $tx->status,
            'status_text' => $statusText,
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->diffForHumans(),
            'note' => $meta['note'] ?? $tx->description,
            'remark' => $tx->type,
            'details' => $details !== '' ? $details : $title,
            'institution' => $meta['institution'] ?? null,
            'institution_id' => $meta['institution_id'] ?? null,
            'institution_code' => $meta['institution_code'] ?? null,
            'institution_location' => $meta['institution_location'] ?? null,
            'provider' => $meta['provider'] ?? null,
            'provider_id' => $meta['provider_id'] ?? null,
            'provider_name' => $meta['provider_name'] ?? $meta['provider'] ?? null,
            'provider_code' => $meta['provider_code'] ?? null,
            'provider_location' => $meta['provider_location'] ?? null,
            'provider_color' => $meta['provider_color'] ?? null,
            'provider_icon' => $meta['provider_icon'] ?? null,
            'account_number' => $meta['account_number'] ?? null,
            'masked_account_number' => $meta['masked_account_number'] ?? null,
            'destination_type' => $meta['destination_type'] ?? null,
            'destination_identifier' => $meta['destination_identifier'] ?? null,
            'masked_destination_identifier' => $meta['masked_destination_identifier'] ?? null,
            'destination_name' => $meta['destination_name'] ?? null,
            'collection_window' => $meta['collection_window'] ?? null,
            'field_hint' => $meta['field_hint'] ?? null,
            'wallet_type' => $meta['wallet_type'] ?? null,
            'service_type' => $meta['service_type'] ?? null,
            'service_type_label' => $meta['service_type_label'] ?? null,
            'member_id' => $meta['member_id'] ?? null,
            'member_name' => $meta['member_name'] ?? null,
            'mobile_number' => $meta['mobile_number'] ?? null,
            'masked_mobile_number' => $meta['masked_mobile_number'] ?? null,
            'national_id' => $meta['national_id'] ?? null,
            'masked_national_id' => $meta['masked_national_id'] ?? null,
            'branch_name' => $meta['branch_name'] ?? null,
            'payment_type' => $meta['payment_type'] ?? null,
            'payment_type_label' => $meta['payment_type_label'] ?? null,
            'member_reference_label' => $meta['member_reference_label'] ?? 'Member ID',
            'fee_type' => $meta['fee_type'] ?? null,
            'student_id' => $meta['student_id'] ?? null,
            'student_name' => $meta['student_name'] ?? null,
            'program' => $meta['program'] ?? null,
            'academic_session' => $meta['academic_session'] ?? null,
            'student_reference_label' => $meta['student_reference_label'] ?? 'Student ID',
            'source_currency' => $sourceCurrency,
            'source_amount' => $sourceAmount,
            'source_fee' => $sourceFee,
            'source_total_debit' => $sourceTotalDebit,
            'payout_currency' => $payoutCurrency,
            'payout_amount' => round((float) ($meta['payout_amount'] ?? $tx->amount), 2),
            'recipient_gets' => $recipientGets,
            'fx_rate' => isset($meta['fx_rate']) ? (float) $meta['fx_rate'] : null,
            'fx_label' => $meta['fx_label'] ?? null,
            'settlement_eta' => $meta['settlement_eta'] ?? null,
            'timeline' => $timeline,
            'last_status_code' => $meta['last_status_code'] ?? null,
            'last_status_note' => $meta['last_status_note'] ?? null,
            'last_status_update_at' => $meta['last_status_update_at'] ?? null,
            'corridor_id' => $meta['corridor_id'] ?? null,
            'corridor_name' => $meta['corridor_name'] ?? null,
            'corridor_country' => $meta['corridor_country'] ?? null,
            'corridor_country_code' => $meta['corridor_country_code'] ?? null,
            'delivery_method' => $meta['delivery_method'] ?? null,
            'delivery_method_label' => $meta['delivery_method_label'] ?? null,
            'recipient_name' => $meta['recipient_name'] ?? null,
            'recipient_phone' => $meta['recipient_phone'] ?? null,
            'recipient_address' => $meta['recipient_address'] ?? null,
            'payout_account' => $meta['payout_account'] ?? null,
            'masked_payout_account' => $meta['masked_payout_account'] ?? null,
            'payout_provider' => $meta['payout_provider'] ?? null,
            'purpose' => $meta['purpose'] ?? null,
            'label' => $meta['offer_label'] ?? null,
            'offer_id' => $meta['offer_id'] ?? null,
            'product_code' => $meta['product_code'] ?? null,
            'principal_bdt' => isset($meta['principal_bdt']) ? (float) $meta['principal_bdt'] : null,
            'principal_currency' => $meta['principal_currency'] ?? null,
            'wallet_credit_amount' => isset($meta['wallet_credit_amount']) ? (float) $meta['wallet_credit_amount'] : null,
            'wallet_credit_currency' => $meta['wallet_credit_currency'] ?? null,
            'service_fee_bdt' => isset($meta['service_fee_bdt']) ? (float) $meta['service_fee_bdt'] : null,
            'service_fee' => isset($meta['service_fee_bdt']) ? (float) $meta['service_fee_bdt'] : null,
            'service_fee_currency' => $meta['service_fee_currency'] ?? null,
            'interest_rate' => isset($meta['interest_rate']) ? (float) $meta['interest_rate'] : null,
            'interest_rate_period' => $meta['interest_rate_period'] ?? null,
            'tenure_months' => isset($meta['tenure_months']) ? (int) $meta['tenure_months'] : null,
            'monthly_installment' => isset($meta['monthly_installment_bdt']) ? (float) $meta['monthly_installment_bdt'] : null,
            'monthly_installment_currency' => $meta['monthly_installment_currency'] ?? null,
            'total_repayable' => isset($meta['total_repayable_bdt']) ? (float) $meta['total_repayable_bdt'] : null,
            'total_repayable_currency' => $meta['total_repayable_currency'] ?? null,
            'remaining_balance_bdt' => isset($meta['remaining_balance_bdt']) ? (float) $meta['remaining_balance_bdt'] : null,
            'remaining_balance_currency' => $meta['remaining_balance_currency'] ?? null,
            'next_due_at' => $meta['next_due_at'] ?? null,
            'maturity_at' => $meta['maturity_at'] ?? null,
            'processing_model' => $meta['processing_model'] ?? null,
            'auto_pay' => isset($meta['auto_pay']) ? (bool) $meta['auto_pay'] : null,
            'score' => isset($meta['score']) ? (int) $meta['score'] : null,
            'loan_status' => $meta['loan_status'] ?? null,
            'schedule' => $loanSchedule->all(),
            'repaid_installments' => $repaidInstallments,
            'remaining_installments' => $loanSchedule->count() - $repaidInstallments,
            'next_due_amount_bdt' => $nextDueAmountBdt,
            'overdue_amount_bdt' => $overdueAmountBdt,
            'paid_at' => $meta['paid_at'] ?? null,
            'closed_at' => $meta['closed_at'] ?? null,
            'last_repayment_at' => $meta['last_repayment_at'] ?? null,
            'last_repayment_reference' => $meta['last_repayment_reference'] ?? null,
            'meta' => $meta,
            'other_data' => [
                'title' => $meta['offer_label'] ?? $title,
                'subtitle' => $meta['institution'] ?? data_get($meta, 'counterparty.name'),
                'note' => $meta['note'] ?? $tx->description,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeAirtimeHistoryRecord(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];
        $statusCode = $this->normalizeAirtimeStatusCode((string) $tx->status);
        $statusText = $this->normalizeAirtimeStatusText((string) $tx->status);
        $countryCode = strtoupper((string) ($meta['country_code'] ?? ''));
        $phone = trim((string) ($meta['phone_number'] ?? ''));
        $operatorName = trim((string) ($meta['operator_name'] ?? ''));

        return [
            'trx' => (string) $tx->tx_ref,
            'amount' => (float) $tx->amount,
            'charge' => (float) $tx->fee,
            'total_amount' => (float) $tx->amount,
            'final_amount' => (float) $tx->net_amount,
            'status' => $statusCode,
            'status_text' => $statusText,
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->toIso8601String(),
            'recipient' => $phone,
            'country_code' => $countryCode !== '' ? $countryCode : null,
            'operator_name' => $operatorName !== '' ? $operatorName : 'Airtime',
            'biller' => $operatorName !== '' ? $operatorName : 'Airtime',
            'reference' => (string) $tx->tx_ref,
            'account_number' => ($countryCode !== '' && $phone !== '') ? ($countryCode.':'.$phone) : $phone,
            'bill_payment_id' => $meta['provider_transaction_id'] ?? null,
            'provider_transaction_id' => $meta['provider_transaction_id'] ?? null,
            'operator_transaction_id' => $meta['operator_transaction_id'] ?? null,
            'provider_status' => $meta['provider_status'] ?? null,
            'wallet_amount' => $meta['wallet_amount'] ?? (float) $tx->amount,
            'wallet_currency' => $meta['wallet_currency'] ?? (string) $tx->currency,
            'provider_request_amount' => $meta['provider_request_amount'] ?? $meta['requested_amount'] ?? null,
            'provider_request_currency' => $meta['provider_request_currency'] ?? $meta['requested_currency'] ?? null,
            'delivered_amount' => $meta['delivered_amount'] ?? null,
            'delivered_currency' => $meta['delivered_currency'] ?? null,
            'operator_id' => isset($meta['operator_id']) && is_numeric($meta['operator_id'])
                ? (int) $meta['operator_id']
                : null,
            'verification_hash' => $meta['verification_hash'] ?? hash('sha256', $tx->tx_ref.'|'.$tx->user_id),
            'note' => $meta['note'] ?? $tx->description,
            'category' => 'airtime',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeAirtimeTopupRecord(AirtimeTopup $row): array
    {
        $tx = $row->transaction;
        $rowMeta = is_array($row->meta) ? $row->meta : [];
        $txMeta = $tx instanceof Transaction && is_array($tx->meta) ? $tx->meta : [];
        $meta = array_replace($rowMeta, $txMeta);
        $statusSource = (string) ($row->status ?: ($tx?->status ?? 'pending'));
        $statusCode = $this->normalizeAirtimeStatusCode($statusSource);
        $statusText = $this->normalizeAirtimeStatusText($statusSource);
        $countryCode = strtoupper((string) ($row->country_code ?: ($meta['country_code'] ?? '')));
        $phone = trim((string) ($row->recipient_mobile ?: ($meta['phone_number'] ?? '')));
        $operatorName = trim((string) ($row->operator_name ?: ($meta['operator_name'] ?? '')));
        $reference = (string) ($row->reference ?: ($tx?->tx_ref ?? ''));
        $createdAt = $tx?->created_at ?? $row->created_at;
        $providerReference = $row->provider_reference ?: ($meta['provider_transaction_id'] ?? null);
        $deliveredAmount = $row->delivered_amount > 0
            ? (float) $row->delivered_amount
            : (float) ($meta['delivered_amount'] ?? 0);
        $deliveredCurrency = $row->delivered_currency ?: ($meta['delivered_currency'] ?? null);

        return [
            'trx' => $reference,
            'amount' => round((float) $row->source_amount, 2),
            'charge' => round((float) $row->source_fee, 2),
            'total_amount' => round((float) $row->source_total_debit, 2),
            'final_amount' => round((float) $row->source_total_debit, 2),
            'status' => $statusCode,
            'status_text' => $statusText,
            'created_at' => optional($createdAt)?->toIso8601String(),
            'created_at_diff' => optional($createdAt)?->diffForHumans(),
            'recipient' => $phone,
            'country_code' => $countryCode !== '' ? $countryCode : null,
            'operator_name' => $operatorName !== '' ? $operatorName : 'Airtime',
            'biller' => $operatorName !== '' ? $operatorName : 'Airtime',
            'reference' => $reference,
            'account_number' => ($countryCode !== '' && $phone !== '') ? ($countryCode.':'.$phone) : $phone,
            'bill_payment_id' => $providerReference ?: ('airtime-'.$row->id),
            'provider_transaction_id' => $providerReference,
            'operator_transaction_id' => $meta['operator_transaction_id'] ?? null,
            'provider_status' => $meta['provider_status'] ?? strtoupper($statusSource),
            'wallet_amount' => round((float) $row->source_amount, 2),
            'wallet_currency' => (string) $row->source_currency,
            'provider_request_amount' => $meta['provider_request_amount'] ?? $meta['requested_amount'] ?? null,
            'provider_request_currency' => $meta['provider_request_currency'] ?? $meta['requested_currency'] ?? null,
            'delivered_amount' => $deliveredAmount > 0 ? round($deliveredAmount, 2) : null,
            'delivered_currency' => $deliveredCurrency,
            'operator_id' => $row->operator_id !== null && $row->operator_id !== ''
                ? (int) $row->operator_id
                : (isset($meta['operator_id']) && is_numeric($meta['operator_id']) ? (int) $meta['operator_id'] : null),
            'verification_hash' => $meta['verification_hash'] ?? hash('sha256', $reference.'|'.$row->user_id),
            'note' => $meta['note'] ?? ($tx?->description ?? null),
            'category' => 'airtime',
        ];
    }

    private function mapReloadlyStatusToLocal(string $providerStatus): string
    {
        $status = strtoupper(trim($providerStatus));
        if (in_array($status, ['SUCCESSFUL', 'SUCCESS', 'SUCCEEDED', 'COMPLETED'], true)) {
            return 'success';
        }

        if (in_array($status, ['PENDING', 'PROCESSING', 'INITIATED', 'IN_PROGRESS'], true)) {
            return 'pending';
        }

        if ($status === '') {
            return 'pending';
        }

        return 'failed';
    }

    private function normalizeAirtimeStatusCode(string $status): string
    {
        return match (strtolower(trim($status))) {
            'success', 'completed', 'succeeded' => 'COMPLETED',
            'pending', 'processing', 'initiated' => 'PENDING',
            default => 'FAILED',
        };
    }

    private function normalizeAirtimeStatusText(string $status): string
    {
        return match (strtolower(trim($status))) {
            'success', 'completed', 'succeeded' => 'Completed',
            'pending', 'processing', 'initiated' => 'Pending',
            default => 'Failed',
        };
    }

    /**
     * @param  array<string, mixed>  $operator
     * @param  list<string>  $supportedWalletCodes
     * @return array<string, mixed>
     */
    private function normalizeProviderOperatorForWallet(
        array $operator,
        string $activeCurrency,
        array $supportedWalletCodes,
    ): array {
        $senderCurrency = strtoupper((string) ($operator['sender_currency_code'] ?? ''));
        $destinationCurrency = strtoupper((string) ($operator['destination_currency_code'] ?? ''));
        $supportsLocalAmounts = (bool) ($operator['supports_local_amounts'] ?? false);
        $exposeProviderAmounts = $senderCurrency !== '' && in_array($senderCurrency, $supportedWalletCodes, true);
        $usingDestinationLocalFixedAmounts = false;
        $fixedAmountDescriptions = is_array($operator['fixed_amount_descriptions'] ?? null)
            ? $operator['fixed_amount_descriptions']
            : [];
        $localFixedAmountDescriptions = is_array($operator['local_fixed_amount_descriptions'] ?? null)
            ? $operator['local_fixed_amount_descriptions']
            : [];

        if (
            $supportsLocalAmounts
            && $destinationCurrency !== ''
            && $destinationCurrency === $activeCurrency
            && ! empty($operator['local_fixed_amounts'])
        ) {
            $operator['fixed_amounts'] = array_values((array) $operator['local_fixed_amounts']);
            $operator['fixed_amount_descriptions'] = $localFixedAmountDescriptions;
            $exposeProviderAmounts = true;
            $usingDestinationLocalFixedAmounts = true;
        }

        if ($exposeProviderAmounts && $senderCurrency !== $activeCurrency) {
            $operator['suggested_amounts'] = collect((array) ($operator['suggested_amounts'] ?? []))
                ->map(fn (mixed $amount): float => $this->walletFlow->convertAmount(
                    (float) $amount,
                    $senderCurrency,
                    $activeCurrency,
                ))
                ->filter(fn (float $amount): bool => $amount > 0)
                ->unique()
                ->values()
                ->all();

            if (! $usingDestinationLocalFixedAmounts) {
                $operator['fixed_amounts'] = collect((array) ($operator['fixed_amounts'] ?? []))
                    ->map(fn (mixed $amount): float => $this->walletFlow->convertAmount(
                        (float) $amount,
                        $senderCurrency,
                        $activeCurrency,
                    ))
                    ->filter(fn (float $amount): bool => $amount > 0)
                    ->unique()
                    ->values()
                    ->all();

                $operator['fixed_amount_descriptions'] = collect($fixedAmountDescriptions)
                    ->mapWithKeys(function (mixed $description, mixed $amount) use ($senderCurrency, $activeCurrency): array {
                        if (! is_numeric($amount)) {
                            return [];
                        }

                        $convertedAmount = $this->walletFlow->convertAmount(
                            (float) $amount,
                            $senderCurrency,
                            $activeCurrency,
                        );

                        return [
                            number_format((float) $convertedAmount, 2, '.', '') => trim((string) $description),
                        ];
                    })
                    ->all();
            }
        }

        if (! $exposeProviderAmounts) {
            $operator['suggested_amounts'] = [];
            $operator['fixed_amounts'] = [];
            $operator['fixed_amount_descriptions'] = [];
        }

        $operator['fixed_amount_details'] = collect((array) ($operator['fixed_amounts'] ?? []))
            ->map(function (mixed $amount) use ($operator): array {
                $normalizedAmount = number_format((float) $amount, 2, '.', '');
                $description = trim((string) (($operator['fixed_amount_descriptions'][$normalizedAmount] ?? '')));

                return [
                    'amount' => round((float) $amount, 2),
                    'description' => $description !== '' ? $description : null,
                ];
            })
            ->values()
            ->all();
        $operator['wallet_currency'] = $activeCurrency;

        // The amount someone types is in wallet money, so the operator's own limits
        // have to be in wallet money too.
        [$walletMin, $walletMax] = $this->operatorLimitsInWalletCurrency(
            $operator,
            $activeCurrency,
            $supportedWalletCodes,
        );
        $operator['wallet_min_amount'] = $walletMin;
        $operator['wallet_max_amount'] = $walletMax;

        return $operator;
    }

    /**
     * The operator's smallest and largest top-up, in the wallet's own currency.
     *
     * @param  array<string, mixed>  $operator
     * @param  list<string>  $supportedWalletCodes
     * @return array{0: ?float, 1: ?float}
     */
    private function operatorLimitsInWalletCurrency(
        array $operator,
        string $walletCurrency,
        array $supportedWalletCodes,
    ): array {
        $senderCurrency = strtoupper((string) ($operator['sender_currency_code'] ?? '')) ?: null;
        $destinationCurrency = strtoupper((string) ($operator['destination_currency_code'] ?? '')) ?: null;
        $supportsLocalAmounts = (bool) ($operator['supports_local_amounts'] ?? false);
        $min = $operator['min_amount'] ?? null;
        $max = $operator['max_amount'] ?? null;
        $localMin = $operator['local_min_amount'] ?? null;
        $localMax = $operator['local_max_amount'] ?? null;

        $round = static fn (mixed $value): ?float => is_numeric($value) && (float) $value > 0
            ? round((float) $value, 2)
            : null;
        $convert = fn (mixed $value, string $from): ?float => is_numeric($value) && (float) $value > 0
            ? round($this->walletFlow->convertAmount((float) $value, $from, $walletCurrency), 2)
            : null;

        if ($senderCurrency !== null && $senderCurrency === $walletCurrency) {
            return [$round($min), $round($max)];
        }

        if ($supportsLocalAmounts && $destinationCurrency !== null && $destinationCurrency === $walletCurrency) {
            return [$round($localMin), $round($localMax)];
        }

        if ($senderCurrency !== null && in_array($senderCurrency, $supportedWalletCodes, true)) {
            return [$convert($min, $senderCurrency), $convert($max, $senderCurrency)];
        }

        if ($supportsLocalAmounts && $destinationCurrency !== null && in_array($destinationCurrency, $supportedWalletCodes, true)) {
            return [$convert($localMin, $destinationCurrency), $convert($localMax, $destinationCurrency)];
        }

        return [null, null];
    }

    /**
     * @param  array<string, mixed>  $operator
     * @param  list<string>  $supportedWalletCodes
     * @return array{
     *   provider_amount:float,
     *   provider_currency:string,
     *   pricing_mode:string,
     *   use_local_amount:bool,
     *   sender_currency:?string,
     *   destination_currency:?string,
     *   supports_local_amounts:bool
     * }
     */
    private function resolveAirtimeProviderPricing(
        array $operator,
        float $walletAmount,
        string $walletCurrency,
        array $supportedWalletCodes,
    ): array {
        $walletCurrency = strtoupper(trim($walletCurrency));
        $senderCurrency = strtoupper((string) ($operator['sender_currency_code'] ?? '')) ?: null;
        $destinationCurrency = strtoupper((string) ($operator['destination_currency_code'] ?? '')) ?: null;
        $supportsLocalAmounts = (bool) ($operator['supports_local_amounts'] ?? false);

        if ($senderCurrency !== null && $walletCurrency === $senderCurrency) {
            return [
                'provider_amount' => round($walletAmount, 2),
                'provider_currency' => $senderCurrency,
                'pricing_mode' => 'sender_direct',
                'use_local_amount' => false,
                'sender_currency' => $senderCurrency,
                'destination_currency' => $destinationCurrency,
                'supports_local_amounts' => $supportsLocalAmounts,
            ];
        }

        if ($supportsLocalAmounts && $destinationCurrency !== null && $walletCurrency === $destinationCurrency) {
            return [
                'provider_amount' => round($walletAmount, 2),
                'provider_currency' => $destinationCurrency,
                'pricing_mode' => 'local_direct',
                'use_local_amount' => true,
                'sender_currency' => $senderCurrency,
                'destination_currency' => $destinationCurrency,
                'supports_local_amounts' => $supportsLocalAmounts,
            ];
        }

        if ($senderCurrency !== null && in_array($senderCurrency, $supportedWalletCodes, true)) {
            return [
                'provider_amount' => $this->walletFlow->convertAmount($walletAmount, $walletCurrency, $senderCurrency),
                'provider_currency' => $senderCurrency,
                'pricing_mode' => 'sender_converted',
                'use_local_amount' => false,
                'sender_currency' => $senderCurrency,
                'destination_currency' => $destinationCurrency,
                'supports_local_amounts' => $supportsLocalAmounts,
            ];
        }

        if ($supportsLocalAmounts && $destinationCurrency !== null && in_array($destinationCurrency, $supportedWalletCodes, true)) {
            return [
                'provider_amount' => $this->walletFlow->convertAmount(
                    $walletAmount,
                    $walletCurrency,
                    $destinationCurrency,
                ),
                'provider_currency' => $destinationCurrency,
                'pricing_mode' => 'local_converted',
                'use_local_amount' => true,
                'sender_currency' => $senderCurrency,
                'destination_currency' => $destinationCurrency,
                'supports_local_amounts' => $supportsLocalAmounts,
            ];
        }

        throw ValidationException::withMessages([
            'amount' => ['Airtime pricing is not available for this wallet currency yet.'],
        ]);
    }

    private function syncAirtimeTransactionIfNeeded($user, Transaction $tx): Transaction
    {
        $status = strtolower(trim((string) $tx->status));
        if (! in_array($status, ['pending', 'processing', 'initiated'], true)) {
            return $tx;
        }

        $meta = is_array($tx->meta) ? $tx->meta : [];
        $providerTransactionId = trim((string) ($meta['provider_transaction_id'] ?? ''));
        if ($providerTransactionId === '' || ! $this->reloadlyAirtime->isConfigured()) {
            return $tx;
        }

        try {
            $providerLookup = $this->reloadlyAirtime->lookupTopup($providerTransactionId);
            if (! is_array($providerLookup)) {
                return $tx;
            }

            return $this->syncAirtimeTransactionFromProvider($user, $tx, $providerLookup);
        } catch (\Throwable) {
            return $tx;
        }
    }

    /**
     * @param  array<string, mixed>  $providerLookup
     */
    private function syncAirtimeTransactionFromProvider($user, Transaction $tx, array $providerLookup): Transaction
    {
        $providerStatus = strtoupper(trim((string) ($providerLookup['provider_status'] ?? '')));
        $localStatus = $this->mapReloadlyStatusToLocal($providerStatus);
        $meta = is_array($tx->meta) ? $tx->meta : [];

        $meta['provider_status'] = $providerStatus !== '' ? $providerStatus : ($meta['provider_status'] ?? 'PENDING');
        $meta['provider_last_sync_at'] = now()->toIso8601String();
        $meta['provider_response'] = $providerLookup['response'] ?? ($meta['provider_response'] ?? null);
        $meta['provider_message'] = $providerLookup['provider_message'] ?? ($meta['provider_message'] ?? null);
        $meta['operator_transaction_id'] = $providerLookup['operator_transaction_id'] ?? ($meta['operator_transaction_id'] ?? null);
        $meta['requested_amount'] = $providerLookup['requested_amount'] ?? ($meta['requested_amount'] ?? null);
        $meta['requested_currency'] = $providerLookup['requested_currency'] ?? ($meta['requested_currency'] ?? null);
        $meta['delivered_amount'] = $providerLookup['delivered_amount'] ?? ($meta['delivered_amount'] ?? null);
        $meta['delivered_currency'] = $providerLookup['delivered_currency'] ?? ($meta['delivered_currency'] ?? null);

        $existingStatus = strtolower(trim((string) $tx->status));
        if ($localStatus === 'failed' && empty($meta['reversal_transaction_ref'])) {
            $refund = $this->walletFlow->record(
                $user,
                $tx->wallet()->firstOrFail(),
                'airtime_refund',
                'credit',
                (float) $tx->amount,
                0,
                (float) $tx->amount,
                'Airtime refund for '.$tx->tx_ref,
                [
                    'reversal_for' => $tx->tx_ref,
                    'gateway' => 'reloadly',
                    'provider_transaction_id' => $meta['provider_transaction_id'] ?? null,
                    'counterparty' => [
                        'type' => 'SYSTEM',
                        'name' => 'Reloadly Reversal',
                    ],
                ],
                'success',
            );

            $meta['reversal_transaction_ref'] = $refund->tx_ref;
            $meta['refunded_at'] = now()->toIso8601String();
        }

        if ($localStatus !== $existingStatus || $meta !== (is_array($tx->meta) ? $tx->meta : [])) {
            $tx->forceFill([
                'status' => $localStatus,
                'meta' => $meta,
            ])->save();
            $this->domainSync->sync($tx->fresh());
        }

        return $tx->fresh();
    }

    /**
     * @return list<string>
     */
    private function supportedWalletCodes(string $displayCurrency = 'USD'): array
    {
        return collect($this->walletFlow->supportedCurrencies($displayCurrency))
            ->pluck('code')
            ->filter(fn (mixed $code): bool => is_string($code) && trim($code) !== '')
            ->map(fn (string $code): string => strtoupper(trim($code)))
            ->values()
            ->all();
    }

    /**
     * @return Collection<int, ServiceCatalogItem>
     */
    private function catalogItems(string $module, string $category): Collection
    {
        return ServiceCatalogItem::query()
            ->where('module', strtolower($module))
            ->where('category', strtolower($category))
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();
    }
}
