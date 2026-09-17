<?php

namespace App\Services;

use App\Models\AddMoneyIntent;
use App\Models\User;
use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

class BkashPaymentService
{
    private string $baseUrl;

    private string $username;

    private string $password;

    private string $appKey;

    private string $appSecret;

    private int $timeoutSeconds;

    public function __construct()
    {
        $this->baseUrl = rtrim((string) config('services.bkash.base_url', ''), '/');
        $this->username = trim((string) config('services.bkash.username', ''));
        $this->password = trim((string) config('services.bkash.password', ''));
        $this->appKey = trim((string) config('services.bkash.app_key', ''));
        $this->appSecret = trim((string) config('services.bkash.app_secret', ''));
        $this->timeoutSeconds = max((int) config('services.bkash.timeout_seconds', 25), 5);
    }

    public function isConfigured(): bool
    {
        return $this->baseUrl !== ''
            && $this->username !== ''
            && $this->password !== ''
            && $this->appKey !== ''
            && $this->appSecret !== '';
    }

    /**
     * @return array<string, mixed>
     */
    public function createAddMoneyCheckout(
        User $user,
        AddMoneyIntent $intent,
        string $callbackUrl,
        float $payableAmount,
        string $payableCurrency = 'BDT',
    ): array {
        $this->assertConfigured();

        $amount = round($payableAmount, 2);
        if ($amount <= 0) {
            throw new RuntimeException('Invalid bKash payment amount.');
        }

        if (strtoupper(trim($payableCurrency)) !== 'BDT') {
            throw new RuntimeException('bKash checkout must settle in BDT.');
        }

        $payload = [
            'mode' => '0011',
            'payerReference' => $this->resolvePayerReference($user),
            'callbackURL' => $callbackUrl,
            'amount' => number_format($amount, 2, '.', ''),
            'currency' => 'BDT',
            'intent' => 'sale',
            'merchantInvoiceNumber' => $this->merchantInvoiceNumber($intent),
        ];

        $response = $this->authorizedHttp($this->grantToken())
            ->post($this->url('/tokenized/checkout/create'), $payload);

        $decoded = $this->decodeResponse($response, 'create payment');
        $paymentId = $this->extractPaymentId($decoded);
        $checkoutUrl = $this->extractCheckoutUrl($decoded);

        if ($paymentId === '' || $checkoutUrl === '') {
            throw new RuntimeException($this->providerMessage($decoded, 'bKash checkout URL is unavailable.'));
        }

        return [
            'payment_id' => $paymentId,
            'checkout_url' => $checkoutUrl,
            'payment_status' => $this->extractTransactionStatus($decoded),
            'merchant_invoice' => (string) ($decoded['merchantInvoiceNumber'] ?? $payload['merchantInvoiceNumber']),
            'response' => $decoded,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function executePayment(string $paymentId): array
    {
        $this->assertConfigured();

        $response = $this->authorizedHttp($this->grantToken())
            ->post($this->url('/tokenized/checkout/execute'), [
                'paymentID' => trim($paymentId),
            ]);

        return $this->decodeResponse($response, 'execute payment');
    }

    /**
     * @return array<string, mixed>
     */
    public function queryPayment(string $paymentId): array
    {
        $this->assertConfigured();

        $response = $this->authorizedHttp($this->grantToken())
            ->post($this->url('/tokenized/checkout/payment/status'), [
                'paymentID' => trim($paymentId),
            ]);

        return $this->decodeResponse($response, 'query payment');
    }

    public function extractPaymentId(array $payload): string
    {
        return trim((string) (
            $payload['paymentID']
            ?? $payload['paymentId']
            ?? data_get($payload, 'data.paymentID')
            ?? ''
        ));
    }

    public function extractCheckoutUrl(array $payload): string
    {
        return trim((string) (
            $payload['bkashURL']
            ?? $payload['bkashUrl']
            ?? data_get($payload, 'data.bkashURL')
            ?? ''
        ));
    }

    public function extractTransactionId(array $payload): ?string
    {
        $value = trim((string) (
            $payload['trxID']
            ?? $payload['trxId']
            ?? data_get($payload, 'data.trxID')
            ?? ''
        ));

        return $value !== '' ? $value : null;
    }

    public function extractTransactionStatus(array $payload): string
    {
        return strtolower(trim((string) (
            $payload['transactionStatus']
            ?? $payload['status']
            ?? data_get($payload, 'data.transactionStatus')
            ?? 'pending'
        )));
    }

    public function isSuccessfulStatus(array $payload): bool
    {
        return in_array($this->extractTransactionStatus($payload), ['completed', 'success'], true);
    }

    public function isPendingStatus(array $payload): bool
    {
        return in_array($this->extractTransactionStatus($payload), ['initiated', 'pending', 'processing'], true);
    }

    public function isCancelledStatus(array $payload): bool
    {
        return in_array($this->extractTransactionStatus($payload), ['cancelled', 'canceled'], true);
    }

    public function providerMessage(array $payload, string $fallback): string
    {
        foreach ([
            'statusMessage',
            'errorMessage',
            'message',
            'data.statusMessage',
            'data.errorMessage',
            'data.message',
        ] as $path) {
            $value = trim((string) data_get($payload, $path, ''));
            if ($value !== '') {
                return $value;
            }
        }

        return $fallback;
    }

    private function assertConfigured(): void
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException('bKash payment gateway is not configured.');
        }
    }

    private function grantToken(): string
    {
        $response = $this->http()
            ->withHeaders([
                'username' => $this->username,
                'password' => $this->password,
            ])
            ->post($this->url('/tokenized/checkout/token/grant'), [
                'app_key' => $this->appKey,
                'app_secret' => $this->appSecret,
            ]);

        $decoded = $this->decodeResponse($response, 'grant token');
        $token = trim((string) ($decoded['id_token'] ?? data_get($decoded, 'data.id_token') ?? ''));

        if ($token === '') {
            throw new RuntimeException($this->providerMessage($decoded, 'Unable to authenticate with bKash.'));
        }

        return $token;
    }

    private function http(): PendingRequest
    {
        return Http::asJson()
            ->acceptJson()
            ->timeout($this->timeoutSeconds);
    }

    private function authorizedHttp(string $token): PendingRequest
    {
        return $this->http()->withHeaders([
            'Authorization' => $token,
            'X-APP-Key' => $this->appKey,
        ]);
    }

    private function url(string $path): string
    {
        return $this->baseUrl.'/'.ltrim($path, '/');
    }

    /**
     * @return array<string, mixed>
     */
    private function decodeResponse(Response $response, string $action): array
    {
        $decoded = $response->json();
        if (! is_array($decoded)) {
            $decoded = [];
        }

        if ($response->successful()) {
            return $decoded;
        }

        throw new RuntimeException(
            'bKash '.$action.' failed with HTTP '.$response->status().': '
            .$this->providerMessage($decoded, 'Unexpected provider response.'),
        );
    }

    private function resolvePayerReference(User $user): string
    {
        $candidates = [
            $user->phone ?? null,
            $user->mobile ?? null,
            $user->email ?? null,
            $user->username ?? null,
        ];

        foreach ($candidates as $candidate) {
            $normalized = preg_replace('/[^A-Za-z0-9]/', '', (string) $candidate) ?? '';
            if ($normalized !== '') {
                return substr($normalized, 0, 20);
            }
        }

        return 'NYZEN'.$user->id;
    }

    private function merchantInvoiceNumber(AddMoneyIntent $intent): string
    {
        $normalized = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', $intent->intent_id) ?? '');
        if ($normalized === '') {
            $normalized = strtoupper(Str::random(12));
        }

        return substr('NZ'.$normalized, 0, 24);
    }
}
