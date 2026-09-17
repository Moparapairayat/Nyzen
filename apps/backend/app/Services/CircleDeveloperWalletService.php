<?php

namespace App\Services;

use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use phpseclib3\Crypt\PublicKeyLoader;
use phpseclib3\Crypt\RSA;
use RuntimeException;

class CircleDeveloperWalletService
{
    public function isConfigured(): bool
    {
        return $this->apiKey() !== ''
            && $this->entitySecretHex() !== ''
            && $this->walletSetId() !== '';
    }

    /**
     * @return array<string, mixed>
     */
    public function configStatus(): array
    {
        return [
            'provider' => 'circle',
            'environment' => $this->environment(),
            'configured' => $this->isConfigured(),
            'wallet_set_id' => $this->walletSetId() !== '' ? $this->walletSetId() : null,
            'base_url' => $this->baseUrl(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function createWalletSet(?string $name = null): array
    {
        $payload = [
            'idempotencyKey' => (string) Str::uuid(),
            'name' => $name ?: 'NyZen Primary Wallet Set',
            'entitySecretCiphertext' => $this->entitySecretCiphertext(),
        ];

        return $this->request('post', '/developer/walletSets', $payload);
    }

    /**
     * @return array<string, mixed>
     */
    public function getWalletSet(string $walletSetId): array
    {
        return $this->request('get', '/developer/walletSets/'.urlencode($walletSetId));
    }

    /**
     * @return array<string, mixed>
     */
    public function createWallet(string $blockchain, string $refId, ?string $name = null): array
    {
        $payload = [
            'idempotencyKey' => (string) Str::uuid(),
            'accountType' => $this->accountType(),
            'walletSetId' => $this->walletSetId(),
            'entitySecretCiphertext' => $this->entitySecretCiphertext(),
            'blockchains' => [strtoupper($blockchain)],
            'count' => 1,
            'name' => $name ?: 'NyZen Wallet '.strtoupper($blockchain),
            'refId' => $refId,
        ];

        return $this->request('post', '/developer/wallets', $payload);
    }

    /**
     * @return array<string, mixed>
     */
    public function getWallet(string $walletId): array
    {
        return $this->request('get', '/wallets/'.urlencode($walletId));
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function getWalletBalances(string $walletId): array
    {
        $response = $this->request('get', '/wallets/'.urlencode($walletId).'/balances');
        $data = $response['data'] ?? [];

        if (is_array($data) && array_is_list($data)) {
            return $data;
        }

        if (is_array($data['tokenBalances'] ?? null)) {
            return $data['tokenBalances'];
        }

        return [];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function createTransfer(array $payload): array
    {
        $body = [
            'idempotencyKey' => (string) ($payload['idempotency_key'] ?? Str::uuid()),
            'walletId' => (string) $payload['wallet_id'],
            'destinationAddress' => (string) $payload['destination_address'],
            'amounts' => [(string) $payload['amount']],
            'feeLevel' => (string) ($payload['fee_level'] ?? 'MEDIUM'),
            'entitySecretCiphertext' => $this->entitySecretCiphertext(),
            'blockchain' => strtoupper((string) $payload['blockchain']),
            'refId' => (string) ($payload['reference'] ?? ''),
        ];

        if (! empty($payload['token_address'])) {
            $body['tokenAddress'] = (string) $payload['token_address'];
        }

        return $this->request('post', '/developer/transactions/transfer', $body);
    }

    /**
     * @return array<string, mixed>
     */
    public function getTransaction(string $transactionId): array
    {
        return $this->request('get', '/transactions/'.urlencode($transactionId));
    }

    /**
     * @return array<string, mixed>
     */
    public function getEntityPublicKey(): array
    {
        return $this->request('get', '/config/entity/publicKey');
    }

    public function generateEntitySecretCiphertext(): string
    {
        return $this->entitySecretCiphertext();
    }

    public function environment(): string
    {
        return strtolower((string) config('services.circle.environment', 'sandbox'));
    }

    private function apiKey(): string
    {
        return trim((string) config('services.circle.api_key', ''));
    }

    private function entitySecretHex(): string
    {
        return trim((string) config('services.circle.entity_secret_hex', ''));
    }

    private function walletSetId(): string
    {
        return trim((string) config('services.circle.wallet_set_id', ''));
    }

    private function accountType(): string
    {
        return strtoupper(trim((string) config('services.circle.account_type', 'EOA')));
    }

    private function baseUrl(): string
    {
        return rtrim((string) config('services.circle.base_url', 'https://api.circle.com/v1/w3s'), '/');
    }

    private function timeoutSeconds(): int
    {
        return (int) config('services.circle.timeout_seconds', 25);
    }

    private function entitySecretCiphertext(): string
    {
        if ($this->entitySecretHex() === '') {
            throw new RuntimeException('Circle entity secret is not configured.');
        }

        $publicKeyPayload = $this->getEntityPublicKey();
        $publicKey = (string) data_get($publicKeyPayload, 'data.publicKey', '');
        if ($publicKey === '') {
            throw new RuntimeException('Circle entity public key response did not include a public key.');
        }

        $rsa = PublicKeyLoader::load($publicKey)
            ->withPadding(RSA::ENCRYPTION_OAEP)
            ->withHash('sha256')
            ->withMGFHash('sha256');

        $plaintext = hex2bin($this->entitySecretHex());
        if ($plaintext === false) {
            throw new RuntimeException('Circle entity secret must be a valid hex string.');
        }

        $ciphertext = $rsa->encrypt($plaintext);
        if ($ciphertext === false) {
            throw new RuntimeException('Circle entity secret encryption failed.');
        }

        return base64_encode($ciphertext);
    }

    /**
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function request(string $method, string $path, array $data = []): array
    {
        $apiKey = $this->apiKey();
        if ($apiKey === '') {
            throw new RuntimeException('Circle API key is not configured.');
        }

        $request = Http::baseUrl($this->baseUrl())
            ->acceptJson()
            ->timeout($this->timeoutSeconds())
            ->withToken($apiKey);

        $response = match (strtolower($method)) {
            'post' => $request->post($path, $data),
            'get' => $request->get($path, $data),
            default => throw new RuntimeException('Unsupported Circle request method: '.$method),
        };

        $this->throwIfFailed($response);

        $json = $response->json();

        return is_array($json) ? $json : [];
    }

    private function throwIfFailed(Response $response): void
    {
        if ($response->successful()) {
            return;
        }

        $json = $response->json();
        $message = data_get($json, 'message')
            ?? data_get($json, 'error')
            ?? data_get($json, 'errors.0.message')
            ?? $response->body();

        throw new RuntimeException(sprintf(
            'Circle request failed with HTTP %d: %s',
            $response->status(),
            trim((string) $message) !== '' ? trim((string) $message) : 'Unknown error',
        ));
    }
}
