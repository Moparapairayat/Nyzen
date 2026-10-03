<?php

namespace App\Services;

use App\Models\ProviderSetting;
use App\Models\StrowalletCardholder;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * The card provider. Cards now come from ZiiroPay (where StroWallet moved its card business):
 * NFC Dollar Cards that work in Google Pay and Apple Pay, after a one-off card KYC. The older
 * StroWallet cards stay reachable for accounts still on them (CARD_PROVIDER=strowallet).
 */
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

    private bool $ziiro;

    public function __construct()
    {
        $settings = ProviderSetting::resolve();
        $this->ziiro = strtolower((string) config('services.cards.provider', 'ziiropay')) === 'ziiropay';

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
        $rawTerminateEndpoint = trim((string) ($settings?->strowallet_terminate_card_endpoint ?: config('services.strowallet.terminate_card_endpoint', '')));
        if ($rawTerminateEndpoint === '' || $rawTerminateEndpoint === 'https://strowallet.com/api/bitvcard/action/status') {
            $rawTerminateEndpoint = "{$this->baseUrl}/cards/terminate";
        }
        $this->terminateCardEndpoint = $rawTerminateEndpoint;
        $this->terminateAction = trim((string) ($settings?->strowallet_terminate_action ?: config('services.strowallet.terminate_action', 'terminate'))) ?: 'terminate';
        $this->cardholderEndpoint = trim((string) config('services.strowallet.cardholder_endpoint', "{$this->baseUrl}/create-user/"));

        if ($this->ziiro) {
            $this->enabled = true;
            $this->publicKey = trim((string) config('services.ziiropay.public_key', ''));
            $this->mode = $this->normalizeMode((string) config('services.ziiropay.mode', 'live')) ?? 'live';
            $this->cardType = 'visa';
        }
    }

    /** Whether cards come from ZiiroPay, whose top-ups and withdrawals settle later. */
    public function isZiiroPay(): bool
    {
        return $this->ziiro;
    }

    public function isSandbox(): bool
    {
        return $this->mode === 'sandbox';
    }

    /**
     * Where a customer's card KYC stands at ZiiroPay: approved, pending, rejected, or null when
     * there is none.
     *
     * @return array{status: string, customer_id: string|null}|null
     */
    public function cardKycStatus(string $email): ?array
    {
        try {
            $payload = $this->ziiroCall('GET', 'cardkycstatus', ['email' => strtolower(trim($email))], 'read card KYC');
        } catch (RuntimeException) {
            return null;
        }
        $status = strtolower(trim((string) data_get($payload, 'data.status', '')));

        return $status === '' ? null : [
            'status' => $status,
            'customer_id' => data_get($payload, 'data.customer_id') !== null ? (string) data_get($payload, 'data.customer_id') : null,
        ];
    }

    /**
     * One ZiiroPay card call. ZiiroPay redirects a trailing slash, which turns a POST into a
     * GET, so paths never end in one; POSTs carry JSON (the card KYC image is too big for a URL).
     *
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>
     */
    private function ziiroCall(string $method, string $path, array $params, string $operation): array
    {
        $this->assertConfigured();
        $url = rtrim((string) config('services.ziiropay.base_url', 'https://ziiropay.com/api'), '/').'/bitvcard/'.trim($path, '/');
        $params = ['public_key' => $this->publicKey, 'mode' => $this->mode] + $params;
        $request = $this->http()->withoutRedirecting();
        // Reading a card or its history is quick or not happening; orders and money get the full wait.
        if ($method === 'GET') {
            $request = $request->timeout(min($this->timeoutSeconds, 10));
        }
        $response = $this->send(fn () => $method === 'GET' ? $request->get($url, $params) : $request->post($url, $params), $operation);

        return $this->decodeResponse($response, $operation) ?? [];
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
        // ZiiroPay's card KYC: the profile already carries its own fields.
        if ($this->ziiro) {
            return $this->ziiroCall('POST', 'cardkyc', $profile, 'submit card KYC');
        }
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
    /**
     * A one-time (non-reloadable) card at ZiiroPay: loaded once, with no card KYC, only the
     * verified ID. Visa or Mastercard.
     *
     * @return array<string, mixed>
     */
    public function createOneTimeCard(string $holderName, float $amount, string $network, string $idNumber, string $idType): array
    {
        if (! $this->ziiro) {
            throw new RuntimeException('One-time cards are only available from ZiiroPay.');
        }
        // While ZiiroPay has one-time cards paused (sandbox too), the flow can still be tried end
        // to end with a made-up card. Sandbox only: live always asks ZiiroPay.
        if ($this->isSandbox() && (bool) config('services.cards.one_time.simulate_in_sandbox', false)) {
            return ['success' => true, 'message' => 'Simulated one-time card (sandbox)', 'response' => [
                'card_id' => 'sim_lite_'.Str::lower(Str::random(10)),
                'card_status' => 'active',
                'card_brand' => strtolower($network) === 'mastercard' ? 'mastercard' : 'visa',
                'name_on_card' => $holderName,
                'last4' => (string) random_int(1000, 9999),
                'reference' => 'SIM_'.Str::upper(Str::random(10)),
            ]];
        }

        return $this->ziiroCall('POST', 'create_litecard', [
            'amount' => $this->formatAmount(max($amount, 0)),
            'brand' => strtolower($network) === 'mastercard' ? 'MASTERCARD' : 'VISA',
            'name_on_card' => trim($holderName) !== '' ? trim($holderName) : 'NYZEN USER',
            'id_number' => $idNumber,
            'id_type' => in_array($idType, ['national_id', 'passport', 'driver_license'], true) ? $idType : 'national_id',
        ], 'create one-time card');
    }

    public function createVirtualCard(User $user, string $holderName, float $prefundAmount = 0, ?string $cardType = null): array
    {
        if ($this->ziiro) {
            $customerId = (string) StrowalletCardholder::query()->where('user_id', $user->id)->value('customer_id');
            if ($customerId === '') {
                throw new RuntimeException('Your card profile isn’t ready yet.');
            }

            return $this->ziiroCall('POST', 'create-nfc-card', [
                'name' => trim($holderName) !== '' ? trim($holderName) : 'NYZEN USER',
                'customer_id' => $customerId,
                'amount' => $this->formatAmount(max($prefundAmount, 0)),
            ], 'create virtual card');
        }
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
        if ($this->ziiro) {
            return ['visa'];
        }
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

    /** What our ZiiroPay account holds in dollars, to fund new cards and top-ups; null if unread. */
    public function accountBalance(): ?float
    {
        try {
            $response = $this->send(fn () => Http::timeout($this->timeoutSeconds)->acceptJson()->get(
                rtrim((string) config('services.ziiropay.base_url', 'https://ziiropay.com/api'), '/').'/wallet/balance/USD',
                ['public_key' => $this->publicKey],
            ), 'read account balance');
        } catch (RuntimeException) {
            return null;
        }
        $balance = $response->json('balance') ?? $response->json('data.balance');

        return $response->successful() && is_numeric($balance) ? round((float) $balance, 2) : null;
    }

    /**
     * @return array<string, mixed>
     */
    public function fetchCardDetails(string $providerCardId): array
    {
        if ($this->ziiro) {
            return $this->ziiroCall('GET', 'fetch-nfccard-detail', ['card_id' => trim($providerCardId)], 'fetch card details');
        }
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
        if ($this->ziiro) {
            return $this->ziiroCall('GET', 'nfc-card-transactions', ['card_id' => trim($providerCardId)], 'fetch card transactions');
        }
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
        if ($this->ziiro) {
            return $this->ziiroCall('POST', 'fund-withdraw-nfccard', [
                'card_id' => trim($providerCardId),
                'amount' => $this->formatAmount($amount),
                'type' => 'fund',
            ], 'fund card');
        }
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
        if ($this->ziiro) {
            return $this->ziiroCall('POST', 'fund-withdraw-nfccard', [
                'card_id' => trim($providerCardId),
                'amount' => $this->formatAmount($amount),
                'type' => 'withdraw',
            ], 'withdraw from card');
        }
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
        if ($this->ziiro) {
            throw new RuntimeException('Card limits are set by the card partner and can’t be raised here.');
        }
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
        if ($this->ziiro) {
            return $this->ziiroCall('POST', 'nfc-cards/status', [
                'card_id' => trim($providerCardId),
                'status' => $freeze ? 'frozen' : 'active',
            ], $freeze ? 'freeze card' : 'unfreeze card');
        }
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
     * Terminate / cancel a virtual card.
     * Documented at: https://strowallet.readme.io/reference/fund-card
     * Endpoint: POST https://ziiropay.com/api/bitvcard/cards/terminate (or https://strowallet.com/api/bitvcard/cards/terminate)
     *
     * @return array<string, mixed>
     */
    public function terminateCard(string $providerCardId): array
    {
        $this->assertConfigured();

        $endpoint = $this->ziiro
            ? rtrim((string) config('services.ziiropay.base_url', 'https://ziiropay.com/api'), '/').'/bitvcard/cards/terminate'
            : $this->terminateCardEndpoint;

        $params = [
            'card_id' => trim($providerCardId),
            'public_key' => $this->publicKey,
        ];
        if ($this->mode !== null) {
            $params['mode'] = $this->mode;
        }

        // Backward compatibility if endpoint was customized to action/status
        if (str_contains($endpoint, 'action/status')) {
            $params['action'] = $this->terminateAction;
        }

        return $this->requestWithQuery(
            endpoint: $endpoint,
            query: $params,
            payload: $params,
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
    /**
     * A timeout or a dropped connection proves nothing about whether the card partner acted, so it
     * is told apart from a refusal.
     *
     * @param  callable(): Response  $request
     */
    private function send(callable $request, string $operation): Response
    {
        try {
            return $request();
        } catch (ConnectionException $exception) {
            throw new CardProviderUnreachable($operation, $exception);
        }
    }

    private function postJson(string $endpoint, array $payload, string $operation): array
    {
        $response = $this->send(fn () => $this->http()->post($this->normalizeEndpoint($endpoint), $payload), $operation);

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

        $response = $this->send(fn () => match ($normalizedMethod) {
            'GET' => $this->http()->get($url),
            default => $this->http()->post($url, $payload),
        }, $operation);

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
