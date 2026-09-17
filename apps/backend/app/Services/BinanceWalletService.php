<?php

namespace App\Services;

use Illuminate\Http\Client\PendingRequest;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class BinanceWalletService
{
    private string $apiKey;

    private string $apiSecret;

    private string $baseUrl;

    private int $timeoutSeconds;

    private int $recvWindow;

    private string $depositAsset;

    private string $depositNetwork;

    private int $depositWindowMinutes;

    public function __construct()
    {
        $this->apiKey = trim((string) config('services.binance.api_key', ''));
        $this->apiSecret = trim((string) config('services.binance.api_secret', ''));
        $this->baseUrl = rtrim((string) config('services.binance.base_url', 'https://api.binance.com'), '/');
        $this->timeoutSeconds = max((int) config('services.binance.timeout_seconds', 20), 5);
        $this->recvWindow = max((int) config('services.binance.recv_window', 5000), 1000);
        $this->depositAsset = strtoupper(trim((string) config('services.binance.deposit_asset', 'USDT')) ?: 'USDT');
        $this->depositNetwork = strtoupper(trim((string) config('services.binance.deposit_network', 'TRX')) ?: 'TRX');
        $this->depositWindowMinutes = max((int) config('services.binance.deposit_window_minutes', 30), 5);
    }

    public function isConfigured(): bool
    {
        return $this->apiKey !== '' && $this->apiSecret !== '';
    }

    public function depositAsset(): string
    {
        return $this->depositAsset;
    }

    public function depositNetwork(): string
    {
        return $this->depositNetwork;
    }

    public function depositWindowMinutes(): int
    {
        return $this->depositWindowMinutes;
    }

    /**
     * @return array<string, mixed>
     */
    public function getDepositAddress(?string $asset = null, ?string $network = null): array
    {
        $coin = strtoupper(trim((string) ($asset ?: $this->depositAsset)));
        $networkCode = strtoupper(trim((string) ($network ?: $this->depositNetwork)));

        $decoded = $this->signedGet('/sapi/v1/capital/deposit/address', [
            'coin' => $coin,
            'network' => $networkCode,
        ], 'fetch deposit address');

        return [
            'address' => trim((string) ($decoded['address'] ?? '')),
            'address_tag' => trim((string) ($decoded['tag'] ?? '')),
            'asset' => strtoupper(trim((string) ($decoded['coin'] ?? $coin))),
            'network' => strtoupper(trim((string) ($networkCode ?: $coin))),
            'url' => isset($decoded['url']) ? trim((string) $decoded['url']) : '',
            'raw' => $decoded,
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function getDepositHistory(
        ?string $asset = null,
        ?int $status = 1,
        ?int $startTime = null,
        ?int $endTime = null,
    ): array {
        $params = [
            'coin' => strtoupper(trim((string) ($asset ?: $this->depositAsset))),
        ];

        if ($status !== null) {
            $params['status'] = $status;
        }

        if ($startTime !== null) {
            $params['startTime'] = $startTime;
        }

        if ($endTime !== null) {
            $params['endTime'] = $endTime;
        }

        $decoded = $this->signedGet('/sapi/v1/capital/deposit/hisrec', $params, 'fetch deposit history');

        if (! is_array($decoded)) {
            throw new RuntimeException('Binance deposit history response was invalid.');
        }

        return array_values(array_filter($decoded, static fn ($row): bool => is_array($row)));
    }

    /**
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>|list<array<string, mixed>>
     */
    private function signedGet(string $path, array $params, string $action): array
    {
        $this->assertConfigured();

        $signedParams = $this->signQuery($params);
        $response = $this->http()->get($this->url($path), $signedParams);

        return $this->decodeResponse($response, $action);
    }

    /**
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>
     */
    private function signQuery(array $params): array
    {
        $params['recvWindow'] = $this->recvWindow;
        $params['timestamp'] = (int) floor(microtime(true) * 1000);

        ksort($params);
        $query = http_build_query($params, '', '&', PHP_QUERY_RFC3986);
        $params['signature'] = hash_hmac('sha256', $query, $this->apiSecret);

        return $params;
    }

    private function assertConfigured(): void
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException('Binance wallet API is not configured.');
        }
    }

    private function http(): PendingRequest
    {
        return Http::timeout($this->timeoutSeconds)
            ->acceptJson()
            ->withHeaders([
                'X-MBX-APIKEY' => $this->apiKey,
            ]);
    }

    private function url(string $path): string
    {
        return $this->baseUrl.'/'.ltrim($path, '/');
    }

    /**
     * @return array<string, mixed>|list<array<string, mixed>>
     */
    private function decodeResponse(Response $response, string $action): array
    {
        if ($response->failed()) {
            $payload = $response->json();
            $message = is_array($payload) ? trim((string) ($payload['msg'] ?? $payload['message'] ?? '')) : '';
            if ($message === '') {
                $message = trim($response->body());
            }

            throw new RuntimeException(sprintf(
                'Binance %s failed with HTTP %d%s',
                $action,
                $response->status(),
                $message !== '' ? ': '.$message : '.',
            ));
        }

        $decoded = $response->json();
        if (! is_array($decoded)) {
            throw new RuntimeException('Binance '.$action.' returned an invalid response.');
        }

        return $decoded;
    }
}
