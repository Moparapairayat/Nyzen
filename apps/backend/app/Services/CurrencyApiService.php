<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class CurrencyApiService
{
    public function isConfigured(): bool
    {
        return $this->apiKey() !== '';
    }

    public function baseCurrency(): string
    {
        return strtoupper((string) config('services.currencyapi.base_currency', 'USD'));
    }

    /**
     * @param  list<string>  $currencies
     * @return array<string, float>
     */
    public function latestRates(array $currencies, ?string $baseCurrency = null, bool $forceRefresh = false): array
    {
        $requestedBase = strtoupper(trim((string) ($baseCurrency ?? $this->baseCurrency())));
        $codes = collect($currencies)
            ->map(fn ($code): string => strtoupper(trim((string) $code)))
            ->filter(fn (string $code): bool => $code !== '')
            ->unique()
            ->values()
            ->all();

        if ($codes === []) {
            return [];
        }

        $cacheKey = $this->cacheKey($requestedBase, $codes);

        if (! $forceRefresh) {
            $cached = Cache::get($cacheKey);
            if (is_array($cached)) {
                return $cached;
            }
        }

        if (! $this->isConfigured()) {
            return [];
        }

        $response = Http::timeout($this->timeoutSeconds())
            ->acceptJson()
            ->get(rtrim($this->baseUrl(), '/').'/latest', [
                'apikey' => $this->apiKey(),
                'base_currency' => $requestedBase,
                'currencies' => implode(',', $codes),
            ]);

        if (! $response->successful()) {
            throw new RuntimeException(
                sprintf(
                    'currencyapi latest rates request failed with HTTP %d.',
                    $response->status(),
                ),
            );
        }

        $payload = $response->json();
        $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];
        $rates = [];
        foreach ($codes as $code) {
            $value = data_get($data, $code.'.value');
            if (! is_numeric($value)) {
                continue;
            }

            $rates[$code] = round((float) $value, 8);
        }

        if ($requestedBase === 'USD') {
            $rates['USD'] = 1.0;
        }

        Cache::put($cacheKey, $rates, now()->addMinutes($this->cacheMinutes()));

        return $rates;
    }

    /**
     * @param  list<string>  $currencies
     */
    public function clearCache(array $currencies, ?string $baseCurrency = null): void
    {
        $requestedBase = strtoupper(trim((string) ($baseCurrency ?? $this->baseCurrency())));
        $codes = collect($currencies)
            ->map(fn ($code): string => strtoupper(trim((string) $code)))
            ->filter(fn (string $code): bool => $code !== '')
            ->unique()
            ->values()
            ->all();

        if ($codes === []) {
            return;
        }

        Cache::forget($this->cacheKey($requestedBase, $codes));
    }

    private function apiKey(): string
    {
        return trim((string) config('services.currencyapi.api_key'));
    }

    private function baseUrl(): string
    {
        return trim((string) config('services.currencyapi.base_url', 'https://api.currencyapi.com/v3'));
    }

    private function timeoutSeconds(): int
    {
        return max(5, (int) config('services.currencyapi.timeout_seconds', 15));
    }

    private function cacheMinutes(): int
    {
        return max(1, (int) config('services.currencyapi.cache_minutes', 1440));
    }

    /**
     * @param  list<string>  $currencies
     */
    private function cacheKey(string $baseCurrency, array $currencies): string
    {
        return 'fx:currencyapi:'.$baseCurrency.':'.sha1(implode(',', $currencies));
    }
}
