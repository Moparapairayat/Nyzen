<?php

namespace App\Services;

use App\Models\ProviderSetting;
use App\Models\User;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class StrowalletVirtualCardService
{
    /** Card networks Strowallet can issue. */
    public const CARD_NETWORKS = ['visa', 'mastercard'];

    private bool $enabled;

    private string $publicKey;

    private ?string $mode;

    private string $cardType;

    private string $baseUrl;

    private int $timeoutSeconds;

    private string $createCardEndpoint;

    private string $cardDetailsEndpoint;

    private string $cardTransactionsEndpoint;

    private string $fundCardEndpoint;

    private string $withdrawCardEndpoint;

    private string $upgradeCardLimitEndpoint;

    private string $freezeUnfreezeEndpoint;

    private string $terminateCardEndpoint;

    private string $terminateAction;

    private string $cardholderEndpoint;

    public function __construct()
    {
        $settings = ProviderSetting::resolve();

        $this->enabled = (bool) ($settings?->strowallet_enabled ?? true);
        $this->publicKey = trim((string) ($settings?->strowallet_public_key ?: config('services.strowallet.public_key', '')));
        $rawMode = trim((string) ($settings?->strowallet_mode ?: config('services.strowallet.mode', ''))) ?: null;
        $this->mode = $this->normalizeMode($rawMode);
        $this->cardType = trim((string) ($settings?->strowallet_card_type ?: config('services.strowallet.card_type', 'visa'))) ?: 'visa';
        $this->baseUrl = rtrim(
            trim((string) ($settings?->strowallet_base_url ?: config('services.strowallet.base_url', 'https://strowallet.com/api/bitvcard'))),
            '/',
        );
        $this->timeoutSeconds = max((int) ($settings?->strowallet_timeout_seconds ?: config('services.strowallet.timeout_seconds', 25)), 5);
        $this->createCardEndpoint = trim((string) ($settings?->strowallet_create_card_endpoint ?: config('services.strowallet.create_card_endpoint', "{$this->baseUrl}/create-card")));
        $this->cardDetailsEndpoint = trim((string) ($settings?->strowallet_card_details_endpoint ?: config('services.strowallet.card_details_endpoint', "{$this->baseUrl}/fetch-card-detail")));
        $this->cardTransactionsEndpoint = trim((string) ($settings?->strowallet_card_transactions_endpoint ?: config('services.strowallet.card_transactions_endpoint', "{$this->baseUrl}/card-transactions")));
        $this->fundCardEndpoint = trim((string) ($settings?->strowallet_fund_card_endpoint ?: config('services.strowallet.fund_card_endpoint', "{$this->baseUrl}/fund-card")));
        $this->withdrawCardEndpoint = trim((string) ($settings?->strowallet_withdraw_card_endpoint ?: config('services.strowallet.withdraw_card_endpoint', "{$this->baseUrl}/card_withdraw")));
        $this->upgradeCardLimitEndpoint = trim((string) ($settings?->strowallet_upgrade_card_limit_endpoint ?: config('services.strowallet.upgrade_card_limit_endpoint', "{$this->baseUrl}/upgradecardlimit")));
        $this->freezeUnfreezeEndpoint = trim((string) ($settings?->strowallet_freeze_unfreeze_endpoint ?: config('services.strowallet.freeze_unfreeze_endpoint', "{$this->baseUrl}/action/status")));
        $this->terminateCardEndpoint = trim((string) ($settings?->strowallet_terminate_card_endpoint ?: config('services.strowallet.terminate_card_endpoint', $this->freezeUnfreezeEndpoint)));
        $this->terminateAction = trim((string) ($settings?->strowallet_terminate_action ?: config('services.strowallet.terminate_action', 'terminate'))) ?: 'terminate';
        $this->cardholderEndpoint = trim((string) config('services.strowallet.cardholder_endpoint', "{$this->baseUrl}/create-user/"));
    }

    /**
     * Registers the customer as a card holder at Strowallet, which every card needs first. The
     * profile carries their identity as verified at NyZen: name, date of birth, ID, address,
     * and links to the ID and selfie images.
     *
     * @param  array<string, string>  $profile
     * @return array<string, mixed>
     */
    public function createCardholder(array $profile): array
    {
        $this->assertConfigured();

        $payload = ['public_key' => $this->publicKey] + $profile;
        if ($this->mode !== null) {
            $payload['mode'] = $this->mode;
        }

        return $this->postJson(
            endpoint: $this->cardholderEndpoint,
            payload: $payload,
            operation: 'register card holder',
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function createVirtualCard(User $user, string $holderName, float $prefundAmount = 0, ?string $cardType = null): array
    {
        $this->assertConfigured();

        $payload = [
            'public_key' => $this->publicKey,
            'card_type' => $cardType ?: $this->cardType,
            'name_on_card' => trim($holderName) !== '' ? trim($holderName) : 'NYZEN USER',
            'customerEmail' => strtolower(trim((string) $user->email)),
            'amount' => $this->formatAmount(max($prefundAmount, 0)),
        ];

        if ($this->mode !== null) {
            $payload['mode'] = $this->mode;
        }

        return $this->postJson(
            endpoint: $this->createCardEndpoint,
            payload: $payload,
            operation: 'create virtual card',
        );
    }

    /**
     * Networks a customer can pick for a new card, the default one first.
     *
     * @return list<string>
     */
    public function availableCardNetworks(): array
    {
        $configured = array_map(
            fn (string $network) => strtolower(trim($network)),
            explode(',', (string) config('services.strowallet.card_networks', '')),
        );
        $networks = array_values(array_intersect(self::CARD_NETWORKS, $configured));
        if ($networks === []) {
            return [$this->cardType];
        }
        if (in_array($this->cardType, $networks, true)) {
            $networks = array_values(array_unique([$this->cardType, ...$networks]));
        }

        return $networks;
    }

    /**
     * @return array<string, mixed>
     */
    public function fetchCardDetails(string $providerCardId): array
    {
        $this->assertConfigured();

        $payload = [
            'card_id' => trim($providerCardId),
            'public_key' => $this->publicKey,
        ];
        if ($this->mode !== null) {
            $payload['mode'] = $this->mode;
        }

        return $this->postJson(
            endpoint: $this->cardDetailsEndpoint,
            payload: $payload,
            operation: 'fetch card details',
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function fetchCardTransactions(string $providerCardId): array
    {
        $this->assertConfigured();

        $payload = [
            'card_id' => trim($providerCardId),
            'public_key' => $this->publicKey,
        ];
        if ($this->mode !== null) {
            $payload['mode'] = $this->mode;
        }

        return $this->postJson(
            endpoint: $this->cardTransactionsEndpoint,
            payload: $payload,
            operation: 'fetch card transactions',
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function fundCard(string $providerCardId, float $amount): array
    {
        $this->assertConfigured();

        $payload = [
            'card_id' => trim($providerCardId),
            'public_key' => $this->publicKey,
            'amount' => $this->formatAmount($amount),
        ];
        if ($this->mode !== null) {
            $payload['mode'] = $this->mode;
        }

        return $this->postJson(
            endpoint: $this->fundCardEndpoint,
            payload: $payload,
            operation: 'fund card',
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function withdrawFromCard(string $providerCardId, float $amount): array
    {
        $this->assertConfigured();

        $payload = [
            'card_id' => trim($providerCardId),
            'public_key' => $this->publicKey,
            'amount' => $this->formatAmount($amount),
        ];
        if ($this->mode !== null) {
            $payload['mode'] = $this->mode;
        }

        return $this->postJson(
            endpoint: $this->withdrawCardEndpoint,
            payload: $payload,
            operation: 'withdraw from card',
        );
    }

    /**
     * @param  array<string, mixed>  $profile
     * @return array<string, mixed>
     */
    public function upgradeCardLimit(string $providerCardId, array $profile): array
    {
        $this->assertConfigured();

        $payload = array_filter([
            'public_key' => $this->publicKey,
            'card_id' => trim($providerCardId),
            'customerId' => trim((string) ($profile['customerId'] ?? '')),
            'cardUserId' => trim((string) ($profile['cardUserId'] ?? '')),
            'firstName' => trim((string) ($profile['firstName'] ?? '')),
            'lastName' => trim((string) ($profile['lastName'] ?? '')),
            'dateOfBirth' => trim((string) ($profile['dateOfBirth'] ?? '')),
            'line1' => trim((string) ($profile['line1'] ?? '')),
            'line2' => trim((string) ($profile['line2'] ?? '')),
            'city' => trim((string) ($profile['city'] ?? '')),
            'state' => trim((string) ($profile['state'] ?? '')),
            'postalCode' => trim((string) ($profile['postalCode'] ?? '')),
            'zipCode' => trim((string) ($profile['zipCode'] ?? '')),
            'country' => strtoupper(trim((string) ($profile['country'] ?? ''))),
            'email' => strtolower(trim((string) ($profile['email'] ?? ''))),
            'phoneNumber' => trim((string) ($profile['phoneNumber'] ?? '')),
        ], static fn ($value): bool => $value !== '' && $value !== null);

        if ($this->mode !== null) {
            $payload['mode'] = $this->mode;
        }

        return $this->postJson(
            endpoint: $this->upgradeCardLimitEndpoint,
            payload: $payload,
            operation: 'upgrade card limit',
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function setFreezeStatus(string $providerCardId, bool $freeze): array
    {
        $this->assertConfigured();

        $query = [
            'action' => $freeze ? 'freeze' : 'unfreeze',
            'card_id' => trim($providerCardId),
            'public_key' => $this->publicKey,
        ];
        if ($this->mode !== null) {
            $query['mode'] = $this->mode;
        }

        return $this->requestWithQuery(
            endpoint: $this->freezeUnfreezeEndpoint,
            query: $query,
            payload: [],
            operation: $freeze ? 'freeze card' : 'unfreeze card',
            method: 'POST',
        );
    }

    /**
     * @return array<string, mixed>
     */
    public function terminateCard(string $providerCardId): array
    {
        $this->assertConfigured();

        $query = [
            'action' => $this->terminateAction,
            'card_id' => trim($providerCardId),
            'public_key' => $this->publicKey,
        ];
        if ($this->mode !== null) {
            $query['mode'] = $this->mode;
        }

        return $this->requestWithQuery(
            endpoint: $this->terminateCardEndpoint,
            query: $query,
            payload: [],
            operation: 'terminate card',
            method: 'POST',
        );
    }

    private function assertConfigured(): void
    {
        if (! $this->enabled) {
            throw new RuntimeException('Strowallet provider is currently disabled.');
        }

        if ($this->publicKey === '') {
            throw new RuntimeException('Strowallet API keys are not configured.');
        }

        if (
            $this->createCardEndpoint === ''
            || $this->cardDetailsEndpoint === ''
            || $this->cardTransactionsEndpoint === ''
            || $this->fundCardEndpoint === ''
            || $this->upgradeCardLimitEndpoint === ''
            || $this->freezeUnfreezeEndpoint === ''
        ) {
            throw new RuntimeException('Strowallet endpoint configuration is incomplete.');
        }
    }

    private function http(): PendingRequest
    {
        // Strowallet authenticates by the public key in each request; the secret key isn't sent.
        return Http::asJson()
            ->acceptJson()
            ->timeout($this->timeoutSeconds);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function postJson(string $endpoint, array $payload, string $operation): array
    {
        $response = $this->http()->post($this->normalizeEndpoint($endpoint), $payload);

        return $this->decodeResponse($response, $operation) ?? [];
    }

    /**
     * @param  array<string, mixed>  $query
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function requestWithQuery(
        string $endpoint,
        array $query,
        array $payload,
        string $operation,
        string $method,
    ): array {
        $normalizedMethod = strtoupper(trim($method));
        $url = $this->appendQuery($this->normalizeEndpoint($endpoint), $query);

        $response = match ($normalizedMethod) {
            'GET' => $this->http()->get($url),
            default => $this->http()->post($url, $payload),
        };

        return $this->decodeResponse($response, $operation) ?? [];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function decodeResponse(Response $response, string $operation): ?array
    {
        $payload = $response->json();
        $message = is_array($payload) ? $this->extractMessage($payload) : '';

        if (! $response->successful()) {
            throw new RuntimeException(
                "Strowallet {$operation} failed with HTTP {$response->status()}: "
                .($message !== '' ? $message : 'Unexpected provider response.'),
            );
        }

        if (! is_array($payload)) {
            throw new RuntimeException("Strowallet {$operation} returned invalid payload.");
        }

        if (array_key_exists('success', $payload) && $payload['success'] === false) {
            throw new RuntimeException(
                "Strowallet {$operation} failed: "
                .($message !== '' ? $message : 'Provider returned unsuccessful response.'),
            );
        }

        return $payload;
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function extractMessage(array $payload): string
    {
        $raw = $payload['message'] ?? null;
        if (is_string($raw)) {
            return trim($raw);
        }

        if (is_array($raw)) {
            $flattened = [];
            array_walk_recursive($raw, function ($value) use (&$flattened): void {
                if (is_scalar($value)) {
                    $flattened[] = (string) $value;
                }
            });

            return trim(implode(' | ', array_filter($flattened)));
        }

        $errors = $payload['errors'] ?? null;
        if (is_array($errors)) {
            $flattened = [];
            array_walk_recursive($errors, function ($value) use (&$flattened): void {
                if (is_scalar($value)) {
                    $flattened[] = (string) $value;
                }
            });

            return trim(implode(' | ', array_filter($flattened)));
        }

        return '';
    }

    /**
     * @param  array<string, mixed>  $query
     */
    private function appendQuery(string $endpoint, array $query): string
    {
        if ($query === []) {
            return $endpoint;
        }

        $separator = str_contains($endpoint, '?') ? '&' : '?';

        return $endpoint.$separator.http_build_query($query);
    }

    private function normalizeEndpoint(string $endpoint): string
    {
        return rtrim(trim($endpoint), '/');
    }

    private function formatAmount(float $amount): string
    {
        return number_format(max($amount, 0), 2, '.', '');
    }

    private function normalizeMode(?string $mode): ?string
    {
        if ($mode === null) {
            return null;
        }

        $normalized = strtolower(trim($mode));
        if ($normalized === '') {
            return null;
        }

        return match ($normalized) {
            'test' => 'sandbox',
            default => $normalized,
        };
    }
}
