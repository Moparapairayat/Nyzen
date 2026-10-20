<?php

namespace App\Services;

use App\Models\Cardholder;
use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * The card partner, ZiiroPay: NFC Dollar Cards that work in Google Pay and Apple Pay, after a
 * one-off card KYC. Docs: https://ziiropay.readme.io
 *
 * Every call carries our public key. ZiiroPay's mode parameter is "sandbox" for its test
 * environment and is left out for live: it turns away "mode=live" as invalid.
 */
class ZiiropayCardService
{
    /** Card networks a one-time card can be ordered on; reloadable cards are Visa only. */
    public const CARD_NETWORKS = ['visa', 'mastercard'];

    private string $publicKey;

    private string $mode;

    private int $timeoutSeconds;

    public function __construct()
    {
        $this->publicKey = trim((string) config('services.ziiropay.public_key', ''));
        $mode = strtolower(trim((string) config('services.ziiropay.mode', 'live')));
        $this->mode = in_array($mode, ['sandbox', 'test'], true) ? 'sandbox' : 'live';
        $this->timeoutSeconds = max((int) config('services.ziiropay.timeout_seconds', 25), 5);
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
            $payload = $this->call('GET', 'cardkycstatus', ['email' => strtolower(trim($email))], 'read card KYC');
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
     * Sends the customer's card KYC, in the fields ZiiroPay asks for.
     *
     * @param  array<string, mixed>  $profile
     * @return array<string, mixed>
     */
    public function submitCardKyc(array $profile): array
    {
        return $this->call('POST', 'cardkyc', $profile, 'submit card KYC');
    }

    /**
     * A one-time (non-reloadable) card: loaded once, with no card KYC, only the verified ID.
     * Visa or Mastercard.
     *
     * @return array<string, mixed>
     */
    public function createOneTimeCard(string $holderName, float $amount, string $network, string $idNumber, string $idType): array
    {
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

        return $this->call('POST', 'create_litecard', [
            'amount' => $this->formatAmount($amount),
            'brand' => strtolower($network) === 'mastercard' ? 'MASTERCARD' : 'VISA',
            'name_on_card' => $this->nameOnCard($holderName),
            'id_number' => $idNumber,
            'id_type' => in_array($idType, ['national_id', 'passport', 'driver_license'], true) ? $idType : 'national_id',
        ], 'create one-time card');
    }

    /**
     * A reloadable NFC Dollar Card for a customer whose card KYC ZiiroPay approved.
     *
     * @return array<string, mixed>
     */
    public function createVirtualCard(User $user, string $holderName, float $prefundAmount = 0): array
    {
        $customerId = (string) Cardholder::query()->where('user_id', $user->id)->value('customer_id');
        if ($customerId === '') {
            throw new RuntimeException('Your card profile isn’t ready yet.');
        }

        return $this->call('POST', 'create-nfc-card', [
            'name' => $this->nameOnCard($holderName),
            'customer_id' => $customerId,
            'amount' => $this->formatAmount($prefundAmount),
        ], 'create virtual card');
    }

    /**
     * Networks a customer can pick for a new reloadable card, the default one first.
     *
     * @return list<string>
     */
    public function availableCardNetworks(): array
    {
        return ['visa'];
    }

    /** What our ZiiroPay account holds in dollars, to fund new cards and top-ups; null if unread. */
    public function accountBalance(): ?float
    {
        try {
            $response = $this->send(fn () => Http::timeout($this->timeoutSeconds)->acceptJson()->get(
                $this->baseUrl().'/wallet/balance/USD',
                ['public_key' => $this->publicKey],
            ), 'read account balance');
        } catch (RuntimeException) {
            return null;
        }
        $balance = $response->json('balance') ?? $response->json('data.balance');

        return $response->successful() && is_numeric($balance) ? round((float) $balance, 2) : null;
    }

    /** @return array<string, mixed> */
    public function fetchCardDetails(string $providerCardId): array
    {
        return $this->call('GET', 'fetch-nfccard-detail', ['card_id' => trim($providerCardId)], 'fetch card details');
    }

    /** @return array<string, mixed> */
    public function fetchCardTransactions(string $providerCardId): array
    {
        return $this->call('GET', 'nfc-card-transactions', ['card_id' => trim($providerCardId)], 'fetch card transactions');
    }

    /** @return array<string, mixed> */
    public function fundCard(string $providerCardId, float $amount): array
    {
        return $this->call('POST', 'fund-withdraw-nfccard', [
            'card_id' => trim($providerCardId),
            'amount' => $this->formatAmount($amount),
            'type' => 'fund',
        ], 'fund card');
    }

    /** @return array<string, mixed> */
    public function withdrawFromCard(string $providerCardId, float $amount): array
    {
        return $this->call('POST', 'fund-withdraw-nfccard', [
            'card_id' => trim($providerCardId),
            'amount' => $this->formatAmount($amount),
            'type' => 'withdraw',
        ], 'withdraw from card');
    }

    /** @return array<string, mixed> */
    public function setFreezeStatus(string $providerCardId, bool $freeze): array
    {
        return $this->call('POST', 'nfc-cards/status', [
            'card_id' => trim($providerCardId),
            'status' => $freeze ? 'frozen' : 'active',
        ], $freeze ? 'freeze card' : 'unfreeze card');
    }

    /** @return array<string, mixed> */
    public function terminateCard(string $providerCardId): array
    {
        return $this->call('POST', 'cards/terminate', ['card_id' => trim($providerCardId)], 'terminate card');
    }

    /**
     * One card call. ZiiroPay redirects a trailing slash, which turns a POST into a GET, so paths
     * never end in one; POSTs carry JSON (the card KYC image is too big for a URL).
     *
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>
     */
    private function call(string $method, string $path, array $params, string $operation): array
    {
        if ($this->publicKey === '') {
            throw new RuntimeException('ZiiroPay API keys are not configured.');
        }
        $url = $this->baseUrl().'/bitvcard/'.trim($path, '/');
        $params = ['public_key' => $this->publicKey] + ($this->isSandbox() ? ['mode' => 'sandbox'] : []) + $params;
        $request = Http::asJson()->acceptJson()->timeout($this->timeoutSeconds)->withoutRedirecting();
        // Reading a card or its history is quick or not happening; orders and money get the full wait.
        if ($method === 'GET') {
            $request = $request->timeout(min($this->timeoutSeconds, 10));
        }
        $response = $this->send(fn () => $method === 'GET' ? $request->get($url, $params) : $request->post($url, $params), $operation);

        return $this->decodeResponse($response, $operation);
    }

    private function baseUrl(): string
    {
        return rtrim((string) config('services.ziiropay.base_url', 'https://ziiropay.com/api'), '/');
    }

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

    /**
     * Refusals are thrown as "ZiiroPay <operation> failed…: <reason>", which the card screens
     * turn into the reason alone.
     *
     * @return array<string, mixed>
     */
    private function decodeResponse(Response $response, string $operation): array
    {
        $payload = $response->json();
        $message = is_array($payload) ? $this->extractMessage($payload) : '';

        if (! $response->successful()) {
            throw new RuntimeException(
                "ZiiroPay {$operation} failed with HTTP {$response->status()}: "
                .($message !== '' ? $message : 'Unexpected provider response.'),
            );
        }

        if (! is_array($payload)) {
            throw new RuntimeException("ZiiroPay {$operation} returned invalid payload.");
        }

        if (array_key_exists('success', $payload) && $payload['success'] === false) {
            throw new RuntimeException(
                "ZiiroPay {$operation} failed: "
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
        foreach ([$payload['message'] ?? null, $payload['errors'] ?? null] as $raw) {
            if (is_string($raw) && trim($raw) !== '') {
                return trim($raw);
            }
            if (is_array($raw)) {
                $flattened = [];
                array_walk_recursive($raw, function ($value) use (&$flattened): void {
                    if (is_scalar($value)) {
                        $flattened[] = (string) $value;
                    }
                });
                $joined = trim(implode(' | ', array_filter($flattened)));
                if ($joined !== '') {
                    return $joined;
                }
            }
        }

        return '';
    }

    private function nameOnCard(string $holderName): string
    {
        return trim($holderName) !== '' ? trim($holderName) : 'NYZEN USER';
    }

    private function formatAmount(float $amount): string
    {
        return number_format(max($amount, 0), 2, '.', '');
    }
}
