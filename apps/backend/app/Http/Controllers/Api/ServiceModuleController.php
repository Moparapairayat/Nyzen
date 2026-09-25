<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AirtimeTopup;
use App\Models\EducationFeePayment;
use App\Models\MfsTransfer;
use App\Models\ServiceCatalogItem;
use App\Models\Transaction;
use App\Models\User;
use App\Services\MfsLifecycleService;
use App\Services\ReloadlyAirtimeService;
use App\Services\TransactionDomainSyncService;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ServiceModuleController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly MfsLifecycleService $mfsLifecycle,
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
            'education_fee' => EducationFeePayment::class,
            default => null,
        };
    }

    private function serializeOperationalModuleRow(string $type, mixed $row): ?array
    {
        return match ($type) {
            'education_fee' => $row instanceof EducationFeePayment ? $this->serializeEducationFeePaymentRecord($row) : null,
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
