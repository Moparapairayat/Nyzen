<?php

namespace App\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class ReloadlyGiftCardService
{
    private string $clientId;

    private string $clientSecret;

    private string $environment;

    private string $authUrl;

    private string $baseUrl;

    private string $audience;

    private int $timeoutSeconds;

    private string $tokenCacheKey;

    public function __construct()
    {
        $this->clientId = trim((string) config('services.reloadly_giftcards.client_id', ''));
        $this->clientSecret = trim((string) config('services.reloadly_giftcards.client_secret', ''));
        $this->environment = strtolower(trim((string) config('services.reloadly_giftcards.environment', 'sandbox'))) ?: 'sandbox';
        $this->authUrl = trim((string) config('services.reloadly_giftcards.auth_url', 'https://auth.reloadly.com/oauth/token'));
        $this->baseUrl = rtrim(
            trim((string) config('services.reloadly_giftcards.base_url', 'https://giftcards-sandbox.reloadly.com')),
            '/',
        );
        $this->audience = trim((string) config('services.reloadly_giftcards.audience', 'https://giftcards-sandbox.reloadly.com'));
        $this->timeoutSeconds = max((int) config('services.reloadly_giftcards.timeout_seconds', 20), 5);
        $this->tokenCacheKey = 'reloadly:giftcards:token:'.md5($this->environment.'|'.$this->clientId);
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
        $this->assertConfigured();

        return Cache::remember(
            'reloadly:giftcards:countries:'.md5($this->baseUrl),
            now()->addHours(6),
            function (): array {
                $response = $this->authorizedHttp()->get($this->url('/countries'));
                $payload = $this->decodeResponse($response, 'load gift card countries');
                $rows = $this->extractRows($payload, ['content', 'countries', 'data', null]);

                return collect($rows)
                    ->map(function (mixed $row): ?array {
                        if (! is_array($row)) {
                            return null;
                        }

                        $isoName = strtoupper(trim((string) ($row['isoName'] ?? $row['iso_name'] ?? '')));
                        $name = trim((string) ($row['name'] ?? $row['countryName'] ?? ''));
                        if ($isoName === '' || $name === '') {
                            return null;
                        }

                        return [
                            'iso_name' => $isoName,
                            'name' => $name,
                            'currency_code' => strtoupper(trim((string) ($row['currencyCode'] ?? $row['currency_code'] ?? ''))),
                            'currency_name' => trim((string) ($row['currencyName'] ?? $row['currency_name'] ?? '')),
                            'flag_url' => trim((string) ($row['flagUrl'] ?? $row['flag_url'] ?? '')),
                        ];
                    })
                    ->filter()
                    ->sortBy('name')
                    ->values()
                    ->all();
            },
        );
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function productsByCountry(string $countryCode, ?string $search = null, int $limit = 60): array
    {
        $countryCode = strtoupper(trim($countryCode));
        if ($countryCode === '') {
            return [];
        }

        $rows = Cache::remember(
            'reloadly:giftcards:products:'.md5($this->baseUrl.'|'.$countryCode),
            now()->addMinutes(45),
            function () use ($countryCode): array {
                $response = $this->authorizedHttp()->get($this->url('/countries/'.rawurlencode($countryCode).'/products'));
                $payload = $this->decodeResponse($response, 'load gift card products');
                $items = $this->extractRows($payload, ['content', 'products', 'data', null]);

                return collect($items)
                    ->map(fn (mixed $row): ?array => $this->mapProduct($row))
                    ->filter()
                    ->values()
                    ->all();
            },
        );

        $search = strtolower(trim((string) $search));
        $limit = max(1, min($limit, 120));

        return collect($rows)
            ->filter(function (array $product) use ($search): bool {
                if (! ($product['is_active'] ?? false)) {
                    return false;
                }

                if (($product['user_id_required'] ?? false) === true) {
                    return false;
                }

                if ($search === '') {
                    return true;
                }

                $haystack = strtolower(implode(' ', array_filter([
                    $product['name'] ?? null,
                    $product['brand_name'] ?? null,
                    $product['category_name'] ?? null,
                    $product['country_name'] ?? null,
                ])));

                return str_contains($haystack, $search);
            })
            ->sortBy([
                ['featured', 'desc'],
                ['brand_name', 'asc'],
                ['name', 'asc'],
            ])
            ->take($limit)
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>|null
     */
    public function productById(string $countryCode, int $productId): ?array
    {
        if ($productId <= 0) {
            return null;
        }

        return collect($this->productsByCountry($countryCode, null, 120))
            ->first(fn (array $product): bool => (int) ($product['product_id'] ?? 0) === $productId);
    }

    /**
     * @param  array<string, mixed>  $options
     * @return array<string, mixed>
     */
    public function purchaseOrder(
        int $productId,
        float $unitPrice,
        int $quantity,
        string $senderName,
        string $recipientName,
        ?string $recipientEmail,
        ?string $recipientPhone,
        string $customIdentifier,
        array $options = [],
    ): array {
        $this->assertConfigured();

        if ($productId <= 0 || $unitPrice <= 0 || $quantity <= 0) {
            throw new RuntimeException('Reloadly gift card purchase requires a valid product, amount, and quantity.');
        }

        $recipientEmail = trim((string) $recipientEmail);
        $recipientPhone = trim((string) $recipientPhone);
        if ($recipientEmail === '' && $recipientPhone === '') {
            throw new RuntimeException('Reloadly gift card purchase requires a recipient email or phone number.');
        }

        $payload = array_filter([
            'productId' => $productId,
            'quantity' => $quantity,
            'unitPrice' => round($unitPrice, 2),
            'senderName' => trim($senderName) !== '' ? trim($senderName) : null,
            'recipientName' => trim($recipientName) !== '' ? trim($recipientName) : null,
            'recipientEmail' => $recipientEmail !== '' ? $recipientEmail : null,
            'recipientPhone' => $recipientPhone !== '' ? $recipientPhone : null,
            'customIdentifier' => trim($customIdentifier) !== '' ? trim($customIdentifier) : null,
            'senderEmail' => trim((string) ($options['sender_email'] ?? '')) ?: null,
        ], static fn (mixed $value): bool => $value !== null);

        $response = $this->authorizedHttp()->post($this->url('/orders'), $payload);

        return $this->decodeResponse($response, 'purchase gift card');
    }

    private function assertConfigured(): void
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException('Reloadly gift card provider is not configured.');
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
                'Reloadly gift card authentication failed with HTTP '.$response->status().': '
                .($message !== '' ? $message : 'Unexpected provider response.'),
            );
        }

        $token = trim((string) ($payload['access_token'] ?? ''));
        if ($token === '') {
            throw new RuntimeException('Reloadly gift card authentication did not return an access token.');
        }

        $expiresIn = max(((int) ($payload['expires_in'] ?? 3600)) - 60, 60);
        Cache::put($this->tokenCacheKey, $token, now()->addSeconds($expiresIn));

        return $token;
    }

    private function http(): PendingRequest
    {
        return Http::asJson()
            ->accept('application/com.reloadly.giftcards-v1+json')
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
    private function mapProduct(mixed $row): ?array
    {
        if (! is_array($row)) {
            return null;
        }

        $productId = (int) ($row['productId'] ?? $row['id'] ?? 0);
        $name = trim((string) ($row['productName'] ?? $row['name'] ?? ''));
        if ($productId <= 0 || $name === '') {
            return null;
        }

        $brandName = trim((string) ($row['brand']['brandName'] ?? $row['brandName'] ?? ''));
        $categoryName = trim((string) ($row['category']['name'] ?? $row['categoryName'] ?? ''));
        $countryCode = strtoupper(trim((string) ($row['country']['isoName'] ?? $row['countryCode'] ?? '')));
        $countryName = trim((string) ($row['country']['name'] ?? $row['countryName'] ?? ''));
        $logoUrl = trim((string) (collect($row['logoUrls'] ?? [])->first() ?? $row['logoUrl'] ?? ''));
        $senderCurrency = strtoupper(trim((string) ($row['senderCurrencyCode'] ?? '')));
        $recipientCurrency = strtoupper(trim((string) ($row['recipientCurrencyCode'] ?? '')));
        $fixedRecipient = $this->normalizeAmounts($row['fixedRecipientDenominations'] ?? []);
        $fixedSender = $this->normalizeAmounts($row['fixedSenderDenominations'] ?? []);
        $fixedMap = $this->normalizeFixedMap($row['fixedRecipientToSenderDenominationsMap'] ?? []);
        $metadata = is_array($row['metadata'] ?? null) ? $row['metadata'] : [];

        return [
            'product_id' => $productId,
            'name' => $name,
            'brand_id' => (int) ($row['brand']['brandId'] ?? $row['brandId'] ?? 0),
            'brand_name' => $brandName !== '' ? $brandName : $name,
            'category_name' => $categoryName !== '' ? $categoryName : 'Gift Card',
            'country_code' => $countryCode,
            'country_name' => $countryName,
            'logo_url' => $logoUrl !== '' ? $logoUrl : null,
            'is_active' => strtoupper(trim((string) ($row['status'] ?? 'ACTIVE'))) === 'ACTIVE',
            'status' => strtoupper(trim((string) ($row['status'] ?? 'ACTIVE'))),
            'global' => (bool) ($row['global'] ?? false),
            'supports_preorder' => (bool) ($row['supportsPreOrder'] ?? false),
            'denomination_type' => strtoupper(trim((string) ($row['denominationType'] ?? 'RANGE'))) ?: 'RANGE',
            'sender_currency_code' => $senderCurrency !== '' ? $senderCurrency : null,
            'recipient_currency_code' => $recipientCurrency !== '' ? $recipientCurrency : null,
            'min_sender_denomination' => $this->nullableFloat($row['minSenderDenomination'] ?? null),
            'max_sender_denomination' => $this->nullableFloat($row['maxSenderDenomination'] ?? null),
            'min_recipient_denomination' => $this->nullableFloat($row['minRecipientDenomination'] ?? null),
            'max_recipient_denomination' => $this->nullableFloat($row['maxRecipientDenomination'] ?? null),
            'fixed_recipient_denominations' => $fixedRecipient,
            'fixed_sender_denominations' => $fixedSender,
            'fixed_recipient_to_sender_map' => $fixedMap,
            'metadata' => $metadata,
            'sender_fee' => round((float) ($row['senderFee'] ?? 0), 2),
            'sender_fee_percentage' => round((float) ($row['senderFeePercentage'] ?? 0), 4),
            'discount_percentage' => round((float) ($row['discountPercentage'] ?? 0), 4),
            'exchange_rate' => round((float) ($row['recipientCurrencyToSenderCurrencyExchangeRate'] ?? 1), 8),
            'redeem_instruction' => [
                'concise' => trim((string) ($row['redeemInstruction']['concise'] ?? '')),
                'verbose' => trim((string) ($row['redeemInstruction']['verbose'] ?? '')),
            ],
            'user_id_required' => (bool) ($row['additionalRequirements']['userIdRequired'] ?? false),
            'suggested_amounts' => $this->suggestedAmounts(
                strtoupper(trim((string) ($row['denominationType'] ?? 'RANGE'))) ?: 'RANGE',
                $fixedRecipient,
                $row['minRecipientDenomination'] ?? null,
                $row['maxRecipientDenomination'] ?? null,
            ),
            'featured' => in_array(strtolower($categoryName), ['shopping', 'entertainment'], true),
        ];
    }

    /**
     * @param  list<float>  $fixedRecipient
     * @return list<float>
     */
    private function suggestedAmounts(string $denominationType, array $fixedRecipient, mixed $minRecipient, mixed $maxRecipient): array
    {
        if ($denominationType === 'FIXED' && $fixedRecipient !== []) {
            return array_slice($fixedRecipient, 0, 8);
        }

        $min = $this->nullableFloat($minRecipient) ?? 0;
        $max = $this->nullableFloat($maxRecipient) ?? 0;
        if ($min <= 0 || $max <= 0 || $max < $min) {
            return [];
        }

        $mid = round(($min + $max) / 2, 2);
        $suggested = [$min, $mid, $max];

        return array_values(array_unique(array_filter(array_map(
            static fn (float $value): float => round($value, 2),
            $suggested,
        ))));
    }

    /**
     * @return array<string, float>
     */
    private function normalizeFixedMap(mixed $value): array
    {
        if (! is_array($value)) {
            return [];
        }

        return collect($value)
            ->mapWithKeys(function (mixed $senderAmount, mixed $recipientAmount): array {
                if (! is_numeric($recipientAmount) || ! is_numeric($senderAmount)) {
                    return [];
                }

                return [
                    number_format((float) $recipientAmount, 2, '.', '') => round((float) $senderAmount, 2),
                ];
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

    private function nullableFloat(mixed $value): ?float
    {
        if (! is_numeric($value)) {
            return null;
        }

        return round((float) $value, 2);
    }
}
