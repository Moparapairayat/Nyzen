<?php

namespace App\Services;

use App\Models\AddMoneyIntent;
use App\Models\User;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class DodoPaymentsService
{
    private string $apiKey;

    private string $publishableKey;

    private string $webhookSecret;

    private bool $useNativeSdk;

    private string $environment;

    private string $baseUrl;

    private int $timeoutSeconds;

    private string $addMoneyProductId;

    /**
     * @var list<string>
     */
    private array $paymentMethods;

    public function __construct()
    {
        $this->apiKey = trim((string) config('services.dodo_payments.api_key', ''));
        $this->publishableKey = trim((string) config('services.dodo_payments.publishable_key', ''));
        $this->webhookSecret = trim((string) config('services.dodo_payments.webhook_secret', ''));
        $this->useNativeSdk = (bool) config('services.dodo_payments.use_native_sdk', false);
        $this->environment = trim((string) config('services.dodo_payments.environment', 'live_mode')) ?: 'live_mode';
        $this->baseUrl = rtrim(
            trim((string) config('services.dodo_payments.base_url', 'https://live.dodopayments.com')),
            '/',
        );
        $this->timeoutSeconds = max((int) config('services.dodo_payments.timeout_seconds', 25), 5);
        $this->addMoneyProductId = trim((string) config('services.dodo_payments.add_money_product_id', ''));

        $rawMethods = explode(',', (string) config('services.dodo_payments.payment_methods', 'credit,debit'));
        $this->paymentMethods = array_values(array_filter(array_map(
            static fn (string $value): string => strtolower(trim($value)),
            $rawMethods,
        )));
    }

    public function isConfigured(): bool
    {
        return $this->apiKey !== '' && $this->addMoneyProductId !== '';
    }

    public function isSdkConfigured(): bool
    {
        return $this->useNativeSdk && $this->isConfigured() && $this->publishableKey !== '';
    }

    public function publishableKey(): string
    {
        return $this->publishableKey;
    }

    public function environment(): string
    {
        return $this->environment;
    }

    public function isWebhookSecretConfigured(): bool
    {
        return $this->webhookSecret !== '';
    }

    public function sdkMode(): string
    {
        return str_contains(strtolower($this->environment), 'test') ? 'test' : 'live';
    }

    public function verifyWebhookSignature(
        string $rawPayload,
        ?string $webhookId,
        ?string $timestamp,
        ?string $signatureHeader,
    ): bool {
        if (! $this->isWebhookSecretConfigured()) {
            return false;
        }

        $webhookId = trim((string) $webhookId);
        $timestamp = trim((string) $timestamp);
        $signatureHeader = trim((string) $signatureHeader);

        if ($webhookId === '' || $timestamp === '' || $signatureHeader === '') {
            return false;
        }

        $signedContent = $webhookId.'.'.$timestamp.'.'.$rawPayload;
        $binarySignature = hash_hmac('sha256', $signedContent, $this->webhookSecret, true);
        $expectedCandidates = array_values(array_unique(array_filter([
            base64_encode($binarySignature),
            hash_hmac('sha256', $signedContent, $this->webhookSecret),
        ])));

        foreach ($this->extractWebhookSignatureCandidates($signatureHeader) as $receivedSignature) {
            foreach ($expectedCandidates as $expectedSignature) {
                if (hash_equals($expectedSignature, $receivedSignature)) {
                    return true;
                }
            }
        }

        return false;
    }

    /**
     * @return array<string, mixed>
     */
    public function createAddMoneyCheckoutSession(
        User $user,
        AddMoneyIntent $intent,
        string $returnUrl,
    ): array {
        $this->assertConfigured();

        $customer = $this->buildCheckoutCustomer($user);

        $payload = [
            'product_cart' => [
                [
                    'product_id' => $this->addMoneyProductId,
                    'quantity' => 1,
                    'amount' => $this->toMinorUnits((float) $intent->amount),
                    'product_currency' => strtoupper((string) $intent->currency),
                ],
            ],
            'return_url' => $returnUrl,
            'customer' => $customer,
            'billing_currency' => strtoupper((string) $intent->currency),
            'metadata' => [
                'intent_id' => $intent->intent_id,
                'user_id' => (string) $user->id,
                'flow' => 'add_money',
            ],
            'payment_link' => true,
            'feature_flags' => [
                'redirect_immediately' => true,
            ],
        ];

        if ($this->paymentMethods !== []) {
            $payload['allowed_payment_method_types'] = $this->paymentMethods;
        }

        $response = $this->http()->post($this->url('/checkouts'), $payload);
        $decoded = $this->decodeResponse($response, 'create checkout session');

        $checkoutUrl = $this->extractCheckoutUrl($decoded);
        $checkoutSessionId = $this->extractCheckoutSessionId($decoded);

        if ($checkoutUrl === null || $checkoutSessionId === null) {
            throw new RuntimeException('Dodo checkout response did not include checkout URL or session ID.');
        }

        return [
            'checkout_url' => $checkoutUrl,
            'checkout_session_id' => $checkoutSessionId,
            'payment_status' => $this->extractPaymentStatus($decoded),
            'response' => $decoded,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function createAddMoneyPaymentIntent(User $user, AddMoneyIntent $intent): array
    {
        $this->assertSdkConfigured();

        $payload = [
            'customer' => $this->buildPaymentCustomer($user),
            'product_cart' => [
                [
                    'product_id' => $this->addMoneyProductId,
                    'quantity' => 1,
                    'amount' => $this->toMinorUnits((float) $intent->amount),
                    'product_currency' => strtoupper((string) $intent->currency),
                ],
            ],
            'billing_currency' => strtoupper((string) $intent->currency),
            'metadata' => [
                'intent_id' => $intent->intent_id,
                'user_id' => (string) $user->id,
                'flow' => 'add_money',
            ],
        ];

        $billing = $this->buildBillingAddress($user);
        if ($billing !== []) {
            $payload['billing'] = $billing;
        }

        $response = $this->http()->post($this->url('/payments'), $payload);
        $decoded = $this->decodeResponse($response, 'create payment intent');

        $clientSecret = $this->extractClientSecret($decoded);
        $paymentId = $this->extractPaymentId($decoded);

        if ($clientSecret === null || $paymentId === null) {
            throw new RuntimeException('Dodo payment response did not include client secret or payment ID.');
        }

        return [
            'client_secret' => $clientSecret,
            'payment_id' => $paymentId,
            'payment_status' => $this->extractPaymentStatus($decoded),
            'publishable_key' => $this->publishableKey,
            'mode' => $this->sdkMode(),
            'response' => $decoded,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function retrieveCheckoutSession(string $checkoutSessionId): array
    {
        $this->assertConfigured();

        $checkoutSessionId = trim($checkoutSessionId);
        if ($checkoutSessionId === '') {
            throw new RuntimeException('Dodo checkout session ID is required.');
        }

        $response = $this->http()->get($this->url('/checkouts/'.rawurlencode($checkoutSessionId)));

        return $this->decodeResponse($response, 'retrieve checkout session');
    }

    /**
     * @return array<string, mixed>
     */
    public function retrievePayment(string $paymentId): array
    {
        $this->assertConfigured();

        $paymentId = trim($paymentId);
        if ($paymentId === '') {
            throw new RuntimeException('Dodo payment ID is required.');
        }

        $response = $this->http()->get($this->url('/payments/'.rawurlencode($paymentId)));

        return $this->decodeResponse($response, 'retrieve payment');
    }

    public function extractClientSecret(array $payload): ?string
    {
        foreach ([
            'client_secret',
            'clientSecret',
            'data.client_secret',
            'data.clientSecret',
        ] as $path) {
            $value = data_get($payload, $path);
            if (is_string($value) && trim($value) !== '') {
                return trim($value);
            }
        }

        return null;
    }

    public function extractCheckoutSessionId(array $payload): ?string
    {
        foreach ([
            'checkout_session_id',
            'session_id',
            'checkout_id',
            'id',
            'data.checkout_session_id',
            'data.session_id',
            'data.checkout_id',
            'data.id',
        ] as $path) {
            $value = data_get($payload, $path);
            if (is_string($value) && trim($value) !== '') {
                return trim($value);
            }
        }

        return null;
    }

    public function extractCheckoutUrl(array $payload): ?string
    {
        foreach ([
            'checkout_url',
            'payment_link',
            'url',
            'data.checkout_url',
            'data.payment_link',
            'data.url',
        ] as $path) {
            $value = data_get($payload, $path);
            if (is_string($value) && trim($value) !== '') {
                return trim($value);
            }
        }

        return null;
    }

    public function extractPaymentId(array $payload): ?string
    {
        foreach ([
            'payment_id',
            'payment.id',
            'payment.payment_id',
            'data.payment_id',
            'data.payment.id',
            'data.payment.payment_id',
            'payments.0.payment_id',
            'payments.0.id',
            'data.payments.0.payment_id',
            'data.payments.0.id',
        ] as $path) {
            $value = data_get($payload, $path);
            if (is_string($value) && trim($value) !== '') {
                return trim($value);
            }
        }

        return null;
    }

    public function extractPaymentStatus(array $payload): string
    {
        foreach ([
            'payment_status',
            'status',
            'checkout_status',
            'payment.status',
            'payment.payment_status',
            'data.payment_status',
            'data.status',
            'data.checkout_status',
            'data.payment.status',
            'data.payment.payment_status',
            'payments.0.status',
            'payments.0.payment_status',
            'data.payments.0.status',
            'data.payments.0.payment_status',
        ] as $path) {
            $value = data_get($payload, $path);
            if (is_string($value) && trim($value) !== '') {
                return strtolower(trim($value));
            }
        }

        return 'pending';
    }

    public function isSuccessfulStatus(string $status): bool
    {
        return in_array(strtolower(trim($status)), ['succeeded', 'successful', 'paid', 'completed', 'success'], true);
    }

    public function isPendingStatus(string $status): bool
    {
        return in_array(
            strtolower(trim($status)),
            ['pending', 'processing', 'initiated', 'created', 'requires_action'],
            true,
        );
    }

    public function isFailedStatus(string $status): bool
    {
        return in_array(strtolower(trim($status)), ['failed', 'cancelled', 'canceled', 'expired'], true);
    }

    private function assertConfigured(): void
    {
        if ($this->apiKey === '') {
            throw new RuntimeException('Dodo Payments API key is not configured.');
        }

        if ($this->addMoneyProductId === '') {
            throw new RuntimeException('Dodo Payments add-money product ID is not configured.');
        }
    }

    private function assertSdkConfigured(): void
    {
        $this->assertConfigured();

        if ($this->publishableKey === '') {
            throw new RuntimeException('Dodo Payments publishable key is not configured.');
        }
    }

    private function http(): PendingRequest
    {
        return Http::asJson()
            ->acceptJson()
            ->timeout($this->timeoutSeconds)
            ->withToken($this->apiKey);
    }

    private function url(string $path): string
    {
        return $this->baseUrl.'/'.ltrim($path, '/');
    }

    private function toMinorUnits(float $amount): int
    {
        return (int) round($amount * 100);
    }

    private function normalizePhoneNumber(mixed $phone): ?string
    {
        $value = trim((string) $phone);
        if ($value === '') {
            return null;
        }

        if (str_starts_with($value, '+')) {
            return $value;
        }

        return null;
    }

    /**
     * @return array<string, mixed>
     */
    private function buildCheckoutCustomer(User $user): array
    {
        $customer = array_filter([
            'email' => strtolower(trim((string) $user->email)),
            'name' => $this->resolveCustomerName($user),
            'phone_number' => $this->normalizePhoneNumber($user->phone ?? $user->mobile ?? null),
        ], static fn (mixed $value): bool => $value !== null && $value !== '');

        $billingAddress = $this->buildBillingAddress($user);
        if ($billingAddress !== []) {
            $customer['billing_address'] = $billingAddress;
        }

        return $customer;
    }

    /**
     * @return array<string, mixed>
     */
    private function buildPaymentCustomer(User $user): array
    {
        return array_filter([
            'email' => strtolower(trim((string) $user->email)),
            'name' => $this->resolveCustomerName($user),
            'phone_number' => $this->normalizePhoneNumber($user->phone ?? $user->mobile ?? null),
        ], static fn (mixed $value): bool => $value !== null && $value !== '');
    }

    /**
     * Dodo only accepts billing address when an ISO2 country is present.
     *
     * @return array<string, string>
     */
    private function buildBillingAddress(User $user): array
    {
        $country = strtoupper(trim((string) ($user->country_code ?? '')));
        if ($country === '') {
            return [];
        }

        return array_filter([
            'street' => trim((string) ($user->address ?? '')),
            'city' => trim((string) ($user->city ?? '')),
            'state' => trim((string) ($user->state ?? '')),
            'country' => $country,
            'zipcode' => trim((string) ($user->zip ?? '')),
        ], static fn (string $value): bool => $value !== '');
    }

    private function resolveCustomerName(User $user): ?string
    {
        $fullName = trim((string) ($user->name ?? ''));
        if ($fullName !== '') {
            return $fullName;
        }

        $first = trim((string) ($user->firstname ?? ''));
        $last = trim((string) ($user->lastname ?? ''));
        $fullName = trim($first.' '.$last);

        return $fullName !== '' ? $fullName : null;
    }

    /**
     * Standard Webhooks signatures may arrive as `v1,<signature>` or `v1=<signature>`.
     *
     * @return list<string>
     */
    private function extractWebhookSignatureCandidates(string $headerValue): array
    {
        $parts = preg_split('/\s+/', trim($headerValue)) ?: [];
        $candidates = [];

        foreach ($parts as $part) {
            $token = trim($part, " \t\n\r\0\x0B,");
            if ($token === '') {
                continue;
            }

            if (preg_match('/^v\d[,=](.+)$/', $token, $matches) === 1) {
                $token = trim((string) ($matches[1] ?? ''));
            }

            if ($token !== '') {
                $candidates[] = $token;
            }
        }

        return array_values(array_unique($candidates));
    }

    /**
     * @return array<string, mixed>
     */
    private function decodeResponse(Response $response, string $operation): array
    {
        $payload = $response->json();

        if (! $response->successful()) {
            $message = $this->extractMessage(is_array($payload) ? $payload : null);
            throw new RuntimeException(
                "Dodo Payments {$operation} failed with HTTP {$response->status()}: "
                .($message !== '' ? $message : 'Unexpected provider response.'),
            );
        }

        if (! is_array($payload)) {
            throw new RuntimeException("Dodo Payments {$operation} returned invalid payload.");
        }

        return $payload;
    }

    /**
     * @param  array<string, mixed>|null  $payload
     */
    private function extractMessage(?array $payload): string
    {
        if ($payload === null) {
            return '';
        }

        foreach (['message', 'detail', 'error', 'reason'] as $key) {
            $value = $payload[$key] ?? null;
            if (is_string($value) && trim($value) !== '') {
                return trim($value);
            }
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
}
