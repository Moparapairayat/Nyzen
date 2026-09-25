<?php

namespace App\Http\Controllers\Api\Services;

use App\Http\Controllers\Api\Concerns\PresentsServiceTransactions;
use App\Http\Controllers\Controller;
use App\Models\AirtimeTopup;
use App\Models\ServiceCatalogItem;
use App\Models\Transaction;
use App\Services\ReloadlyAirtimeService;
use App\Services\ServiceCatalog;
use App\Services\TransactionDomainSyncService;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Mobile top-ups through Reloadly: countries, operators, a top-up and its history.
 */
class AirtimeController extends Controller
{
    use PresentsServiceTransactions;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly ReloadlyAirtimeService $reloadlyAirtime,
        private readonly TransactionDomainSyncService $domainSync,
        private readonly ServiceCatalog $catalog,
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

        $catalog = $this->catalog->catalogItems('airtime', 'country')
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

        $catalog = $this->catalog->catalogItems('airtime', 'operator')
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
        TransactionPin::verify($user, (string) $validated['pin']);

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
                idempotencyKey: 'refund:'.$tx->tx_ref,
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
}
