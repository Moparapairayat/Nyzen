<?php

namespace App\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class ReloadlyAirtimeService
{
    private string $clientId;

    private string $clientSecret;

    private string $environment;

    private string $authUrl;

    private string $baseUrl;

    private string $audience;

    private int $timeoutSeconds;

    private string $senderCountryCode;

    private string $senderPhone;

    private string $tokenCacheKey;

    public function __construct()
    {
        $this->clientId = trim((string) config('services.reloadly.client_id', ''));
        $this->clientSecret = trim((string) config('services.reloadly.client_secret', ''));
        $this->environment = strtolower(trim((string) config('services.reloadly.environment', 'sandbox'))) ?: 'sandbox';
        $this->authUrl = trim((string) config('services.reloadly.auth_url', 'https://auth.reloadly.com/oauth/token'));
        $this->baseUrl = rtrim(
            trim((string) config('services.reloadly.base_url', 'https://topups-sandbox.reloadly.com')),
            '/',
        );
        $this->audience = trim((string) config('services.reloadly.audience', 'https://topups.reloadly.com'));
        $this->timeoutSeconds = max((int) config('services.reloadly.timeout_seconds', 20), 5);
        $this->senderCountryCode = strtoupper(trim((string) config('services.reloadly.sender_country_code', '')));
        $this->senderPhone = preg_replace('/\D+/', '', (string) config('services.reloadly.sender_phone', '')) ?? '';
        $this->tokenCacheKey = 'reloadly:airtime:token:'.md5($this->environment.'|'.$this->clientId);
    }

    public function isConfigured(): bool
    {
        return $this->clientId !== ''
            && $this->clientSecret !== ''
            && $this->authUrl !== ''
            && $this->baseUrl !== ''
            && $this->audience !== '';
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function countries(): array
    {
        $response = $this->authorizedHttp()->get($this->url('/countries'));
        $payload = $this->decodeResponse($response, 'load countries');
        $rows = $this->extractRows($payload, [
            'content',
            'countries',
            'data',
            null,
        ]);

        return collect($rows)
            ->map(function (mixed $row): ?array {
                if (! is_array($row)) {
                    return null;
                }

                $isoName = strtoupper(trim((string) (
                    $row['isoName']
                    ?? $row['iso_name']
                    ?? $row['code']
                    ?? ''
                )));
                $name = trim((string) ($row['name'] ?? $row['countryName'] ?? ''));
                if ($isoName === '' || $name === '') {
                    return null;
                }

                $callingCodes = collect($row['callingCodes'] ?? $row['calling_codes'] ?? [])
                    ->map(static fn (mixed $value): string => preg_replace('/\D+/', '', (string) $value) ?? '')
                    ->filter(static fn (string $value): bool => $value !== '')
                    ->values()
                    ->all();

                return [
                    'iso_name' => $isoName,
                    'name' => $name,
                    'calling_codes' => $callingCodes,
                    'currency_code' => strtoupper(trim((string) (
                        $row['currencyCode']
                        ?? $row['currency_code']
                        ?? ''
                    ))),
                    'flag' => trim((string) ($row['flag'] ?? '')),
                ];
            })
            ->filter()
            ->values()
            ->all();
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function operatorsByCountry(string $countryCode): array
    {
        $countryCode = strtoupper(trim($countryCode));
        if ($countryCode === '') {
            return [];
        }

        $response = $this->authorizedHttp()->get($this->url('/operators/countries/'.rawurlencode($countryCode)));
        $payload = $this->decodeResponse($response, 'load operators');
        $rows = $this->extractRows($payload, [
            'content',
            'operators',
            'data',
            null,
        ]);

        return collect($rows)
            ->map(fn (mixed $row): ?array => $this->mapOperator($row))
            ->filter()
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>|null
     */
    public function operatorById(string $countryCode, int $operatorId): ?array
    {
        return collect($this->operatorsByCountry($countryCode))
            ->first(fn (array $operator): bool => (int) ($operator['id'] ?? 0) === $operatorId);
    }

    /**
     * @return array<string, mixed>|null
     */
    public function detectOperatorForPhone(
        string $countryCode,
        string $phoneNumber,
        ?string $callingCode = null,
    ): ?array {
        $this->assertConfigured();

        $countryCode = strtoupper(trim($countryCode));
        $recipientPhone = preg_replace('/\D+/', '', $phoneNumber) ?? '';
        $callingCode = preg_replace('/\D+/', '', (string) $callingCode) ?? '';

        if ($countryCode === '' || $recipientPhone === '') {
            throw new RuntimeException('Reloadly requires a valid phone number for operator detection.');
        }

        $candidates = [$recipientPhone];
        if ($callingCode !== '' && ! str_starts_with($recipientPhone, $callingCode)) {
            $candidates[] = $callingCode.$recipientPhone;
        }

        foreach (array_values(array_unique(array_filter($candidates))) as $candidate) {
            $response = $this->authorizedHttp()->get(
                $this->url(
                    '/operators/auto-detect/phone/'
                    .rawurlencode($candidate)
                    .'/countries/'
                    .rawurlencode($countryCode),
                ),
            );

            $payload = $response->json();
            if (! is_array($payload)) {
                $payload = [];
            }

            if (! $response->successful()) {
                $errorCode = strtoupper(trim((string) ($payload['errorCode'] ?? $payload['error_code'] ?? '')));
                $message = strtolower(trim((string) (
                    $payload['message']
                    ?? $payload['info']
                    ?? $payload['error']
                    ?? $payload['errorCode']
                    ?? ''
                )));

                if (
                    $response->status() === 404
                    || str_contains($errorCode, 'AUTO_DETECT')
                    || str_contains($message, 'auto detect')
                    || str_contains($message, 'not found')
                ) {
                    continue;
                }

                throw new RuntimeException(
                    'Reloadly auto-detect operator failed with HTTP '.$response->status().': '
                    .(trim((string) ($payload['message'] ?? $payload['error'] ?? '')) ?: 'Unexpected provider response.'),
                );
            }

            $operator = $this->mapOperator($payload['operator'] ?? $payload);
            if ($operator !== null) {
                return $operator;
            }
        }

        return null;
    }

    /**
     * @return array<string, mixed>
     */
    public function createTopup(
        string $countryCode,
        string $phoneNumber,
        int $operatorId,
        float $amount,
        string $customIdentifier,
        bool $useLocalAmount = false,
    ): array {
        $this->assertConfigured();

        $countryCode = strtoupper(trim($countryCode));
        $recipientPhone = preg_replace('/\D+/', '', $phoneNumber) ?? '';
        $formattedAmount = round($amount, 2);

        if ($countryCode === '' || $recipientPhone === '') {
            throw new RuntimeException('Reloadly requires a valid recipient phone number.');
        }

        if ($operatorId <= 0 || $formattedAmount <= 0) {
            throw new RuntimeException('Reloadly requires a valid operator and amount.');
        }

        $payload = [
            'operatorId' => $operatorId,
            'amount' => $formattedAmount,
            'useLocalAmount' => $useLocalAmount,
            'customIdentifier' => trim($customIdentifier) !== '' ? trim($customIdentifier) : null,
            'recipientPhone' => [
                'countryCode' => $countryCode,
                'number' => $recipientPhone,
            ],
        ];

        if ($this->senderCountryCode !== '' && $this->senderPhone !== '') {
            $payload['senderPhone'] = [
                'countryCode' => $this->senderCountryCode,
                'number' => $this->senderPhone,
            ];
        }

        $response = $this->authorizedHttp()->post($this->url('/topups-async'), array_filter(
            $payload,
            static fn (mixed $value): bool => $value !== null,
        ));
        $created = $this->decodeResponse($response, 'create airtime top-up');

        $providerTransactionId = trim((string) (
            $created['transactionId']
            ?? $created['transaction_id']
            ?? $created['id']
            ?? data_get($created, 'transaction.transactionId')
            ?? ''
        ));

        if ($providerTransactionId === '') {
            throw new RuntimeException('Reloadly did not return a transaction ID.');
        }

        try {
            $lookup = $this->lookupTopup($providerTransactionId);

            return array_merge($lookup, [
                'response' => [
                    'create' => $created,
                    'status' => $lookup['response'] ?? null,
                ],
                'use_local_amount' => $useLocalAmount,
            ]);
        } catch (\Throwable) {
            return [
                'provider_transaction_id' => $providerTransactionId,
                'provider_status' => 'PENDING',
                'provider_message' => trim((string) (
                    $created['message']
                    ?? $created['info']
                    ?? 'Reloadly top-up submitted for processing.'
                )),
                'response' => $created,
                'use_local_amount' => $useLocalAmount,
            ];
        }
    }

    /**
     * @return array<string, mixed>|null
     */
    public function lookupTopup(string $providerTransactionId): ?array
    {
        $providerTransactionId = trim($providerTransactionId);
        if ($providerTransactionId === '') {
            return null;
        }

        $response = $this->authorizedHttp()->get(
            $this->url('/topups/'.rawurlencode($providerTransactionId).'/status'),
        );
        $payload = $this->decodeResponse($response, 'lookup airtime top-up');
        $transaction = $this->extractTransactionPayload($payload);
        $status = strtoupper(trim((string) (
            $transaction['status']
            ?? $payload['status']
            ?? 'PENDING'
        )));

        return [
            'provider_transaction_id' => trim((string) (
                $transaction['transactionId']
                ?? $transaction['transaction_id']
                ?? $providerTransactionId
            )),
            'provider_status' => $status !== '' ? $status : 'PENDING',
            'provider_message' => trim((string) (
                $payload['message']
                ?? $transaction['info']
                ?? $transaction['statusMessage']
                ?? ''
            )),
            'operator_transaction_id' => trim((string) (
                $transaction['operatorTransactionId']
                ?? $transaction['operator_transaction_id']
                ?? ''
            )) ?: null,
            'requested_amount' => $this->nullableFloat(
                $transaction['requestedAmount'] ?? $transaction['requested_amount'] ?? null,
            ),
            'requested_currency' => $this->nullableUpper(
                $transaction['requestedAmountCurrencyCode'] ?? $transaction['requested_currency'] ?? null,
            ),
            'delivered_amount' => $this->nullableFloat(
                $transaction['deliveredAmount'] ?? $transaction['delivered_amount'] ?? null,
            ),
            'delivered_currency' => $this->nullableUpper(
                $transaction['deliveredAmountCurrencyCode'] ?? $transaction['delivered_currency'] ?? null,
            ),
            'operator_name' => trim((string) (
                $transaction['operatorName']
                ?? $transaction['operator_name']
                ?? ''
            )) ?: null,
            'country_code' => $this->nullableUpper(
                $transaction['countryCode'] ?? $transaction['country_code'] ?? null,
            ),
            'response' => $payload,
        ];
    }

    private function assertConfigured(): void
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException('Reloadly airtime provider is not configured.');
        }
    }

    private function token(): string
    {
        $cached = Cache::get($this->tokenCacheKey);
        if (is_string($cached) && trim($cached) !== '') {
            return trim($cached);
        }

        $response = Http::asJson()
            ->acceptJson()
            ->timeout($this->timeoutSeconds)
            ->post($this->authUrl, [
                'client_id' => $this->clientId,
                'client_secret' => $this->clientSecret,
                'grant_type' => 'client_credentials',
                'audience' => $this->audience,
            ]);

        $payload = $response->json();
        if (! $response->successful() || ! is_array($payload)) {
            $message = is_array($payload)
                ? trim((string) ($payload['message'] ?? $payload['error_description'] ?? $payload['error'] ?? ''))
                : '';

            throw new RuntimeException(
                'Reloadly authentication failed with HTTP '.$response->status().': '
                .($message !== '' ? $message : 'Unexpected provider response.'),
            );
        }

        $token = trim((string) ($payload['access_token'] ?? ''));
        if ($token === '') {
            throw new RuntimeException('Reloadly authentication did not return an access token.');
        }

        $expiresIn = max(((int) ($payload['expires_in'] ?? 3600)) - 60, 60);
        Cache::put($this->tokenCacheKey, $token, now()->addSeconds($expiresIn));

        return $token;
    }

    private function http(): PendingRequest
    {
        return Http::asJson()
            ->accept('application/com.reloadly.topups-v1+json')
            ->timeout($this->timeoutSeconds);
    }

    private function authorizedHttp(): PendingRequest
    {
        return $this->http()->withToken($this->token());
    }

    private function url(string $path): string
    {
        return $this->baseUrl.'/'.ltrim($path, '/');
    }

    /**
     * @return array<string, mixed>
     */
    private function decodeResponse(Response $response, string $operation): array
    {
        $payload = $response->json();
        if (! is_array($payload)) {
            $payload = [];
        }

        if ($response->successful()) {
            return $payload;
        }

        $message = trim((string) (
            $payload['message']
            ?? $payload['info']
            ?? $payload['error']
            ?? $payload['errorCode']
            ?? ''
        ));

        throw new RuntimeException(
            'Reloadly '.$operation.' failed with HTTP '.$response->status().': '
            .($message !== '' ? $message : 'Unexpected provider response.'),
        );
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  list<string|null>  $paths
     * @return list<mixed>
     */
    private function extractRows(array $payload, array $paths): array
    {
        foreach ($paths as $path) {
            $value = $path === null ? $payload : data_get($payload, $path);
            if (is_array($value)) {
                if (array_is_list($value)) {
                    return $value;
                }

                $list = array_values(array_filter(
                    $value,
                    static fn (mixed $row): bool => is_array($row),
                ));
                if ($list !== []) {
                    return $list;
                }
            }
        }

        return [];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function mapOperator(mixed $row): ?array
    {
        if (! is_array($row)) {
            return null;
        }

        $id = (int) ($row['operatorId'] ?? $row['id'] ?? 0);
        $name = trim((string) ($row['name'] ?? $row['operatorName'] ?? ''));
        if ($id <= 0 || $name === '') {
            return null;
        }

        $senderCurrency = strtoupper(trim((string) (
            $row['senderCurrencyCode']
            ?? $row['sender_currency_code']
            ?? ''
        )));
        $destinationCurrency = strtoupper(trim((string) (
            $row['destinationCurrencyCode']
            ?? $row['destination_currency_code']
            ?? ''
        )));

        return [
            'id' => $id,
            'name' => $name,
            'suggested_amounts' => $this->normalizeAmounts(
                $row['suggestedAmounts'] ?? $row['suggested_amounts'] ?? [],
            ),
            'fixed_amounts' => $this->normalizeAmounts(
                $row['fixedAmounts'] ?? $row['fixed_amounts'] ?? [],
            ),
            'local_fixed_amounts' => $this->normalizeAmounts(
                $row['localFixedAmounts'] ?? $row['local_fixed_amounts'] ?? [],
            ),
            'fixed_amount_descriptions' => $this->normalizeAmountDescriptions(
                $row['fixedAmountsDescriptions'] ?? $row['fixed_amounts_descriptions'] ?? [],
            ),
            'local_fixed_amount_descriptions' => $this->normalizeAmountDescriptions(
                $row['localFixedAmountsDescriptions'] ?? $row['local_fixed_amounts_descriptions'] ?? [],
            ),
            'is_data_product' => (bool) ($row['data'] ?? $row['is_data_product'] ?? false),
            'is_bundle_product' => (bool) ($row['bundle'] ?? $row['is_bundle_product'] ?? false),
            'is_pin_product' => (bool) ($row['pin'] ?? $row['is_pin_product'] ?? false),
            'sender_currency_code' => $senderCurrency !== '' ? $senderCurrency : null,
            'destination_currency_code' => $destinationCurrency !== '' ? $destinationCurrency : null,
            'country_code' => $this->nullableUpper($row['countryCode'] ?? $row['country_code'] ?? null),
            'supports_local_amounts' => (bool) ($row['supportsLocalAmounts'] ?? $row['supports_local_amounts'] ?? false),
            'supports_geographical_recharge_plans' => (bool) (
                $row['supportsGeographicalRechargePlans']
                ?? $row['supports_geographical_recharge_plans']
                ?? false
            ),
            'denomination_type' => trim((string) ($row['denominationType'] ?? $row['denomination_type'] ?? '')) ?: null,
            'min_amount' => $this->nullableFloat($row['minAmount'] ?? $row['min_amount'] ?? null),
            'max_amount' => $this->nullableFloat($row['maxAmount'] ?? $row['max_amount'] ?? null),
            'local_min_amount' => $this->nullableFloat(
                $row['localMinAmount'] ?? $row['local_min_amount'] ?? null,
            ),
            'local_max_amount' => $this->nullableFloat(
                $row['localMaxAmount'] ?? $row['local_max_amount'] ?? null,
            ),
            'logo_urls' => array_values(array_filter((array) ($row['logoUrls'] ?? $row['logo_urls'] ?? []))),
            'raw' => $row,
        ];
    }

    /**
     * @return array<string, string>
     */
    private function normalizeAmountDescriptions(mixed $value): array
    {
        if (! is_array($value)) {
            return [];
        }

        return collect($value)
            ->mapWithKeys(function (mixed $description, mixed $amount): array {
                if (! is_numeric($amount)) {
                    return [];
                }

                $normalizedAmount = number_format((float) $amount, 2, '.', '');
                $normalizedDescription = trim((string) $description);

                if ($normalizedAmount === '' || $normalizedDescription === '') {
                    return [];
                }

                return [$normalizedAmount => preg_replace('/\s+/', ' ', $normalizedDescription) ?? $normalizedDescription];
            })
            ->all();
    }

    /**
     * @return list<float>
     */
    private function normalizeAmounts(mixed $value): array
    {
        if (! is_array($value)) {
            return [];
        }

        return collect($value)
            ->map(function (mixed $amount): ?float {
                if (! is_numeric($amount)) {
                    return null;
                }

                $normalized = round((float) $amount, 2);

                return $normalized > 0 ? $normalized : null;
            })
            ->filter()
            ->unique()
            ->values()
            ->all();
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function extractTransactionPayload(array $payload): array
    {
        $transaction = data_get($payload, 'transaction');
        if (is_array($transaction)) {
            return $transaction;
        }

        return $payload;
    }

    private function nullableFloat(mixed $value): ?float
    {
        if (! is_numeric($value)) {
            return null;
        }

        return round((float) $value, 2);
    }

    private function nullableUpper(mixed $value): ?string
    {
        $normalized = strtoupper(trim((string) $value));

        return $normalized !== '' ? $normalized : null;
    }
}
