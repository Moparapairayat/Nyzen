<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Throwable;

class CurrencyApiService
{
    public function isConfigured(): bool
    {
        return $this->apiKey() !== '' || $this->currencyLayerKey() !== '' || (bool) config('services.currencyapi.enable_open_fallback', true);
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
            if (is_array($cached) && ! empty($cached)) {
                return $cached;
            }
        }

        $rates = [];
        $preferred = $this->provider();

        // 1. Try preferred provider first
        if ($preferred === 'currencylayer' && $this->currencyLayerKey() !== '') {
            try {
                $rates = $this->fetchFromCurrencyLayer($requestedBase, $codes);
            } catch (Throwable) {
                $rates = [];
            }
        } elseif ($this->apiKey() !== '') {
            try {
                $rates = $this->fetchFromCurrencyApi($requestedBase, $codes);
            } catch (Throwable) {
                $rates = [];
            }
        }

        // 2. Try alternate provider if primary failed/unset
        if ($rates === []) {
            if ($preferred === 'currencylayer' && $this->apiKey() !== '') {
                try {
                    $rates = $this->fetchFromCurrencyApi($requestedBase, $codes);
                } catch (Throwable) {
                    $rates = [];
                }
            } elseif ($this->currencyLayerKey() !== '') {
                try {
                    $rates = $this->fetchFromCurrencyLayer($requestedBase, $codes);
                } catch (Throwable) {
                    $rates = [];
                }
            }
        }

        // 3. Fallback to Open Exchange Rates (free, live, no API key required)
        if ($rates === [] && (bool) config('services.currencyapi.enable_open_fallback', true)) {
            try {
                $rates = $this->fetchFromOpenExchangeRates($requestedBase, $codes);
            } catch (Throwable) {
                $rates = [];
            }
        }

        if ($rates === []) {
            return [];
        }

        if ($requestedBase === 'USD') {
            $rates['USD'] = 1.0;
        }

        Cache::put($cacheKey, $rates, now()->addMinutes($this->cacheMinutes()));

        return $rates;
    }

    /**
     * @param  list<string>  $codes
     * @return array<string, float>
     */
    private function fetchFromCurrencyApi(string $base, array $codes): array
    {
        $response = Http::timeout($this->timeoutSeconds())
            ->acceptJson()
            ->get(rtrim($this->baseUrl(), '/').'/latest', [
                'apikey' => $this->apiKey(),
                'base_currency' => $base,
                'currencies' => implode(',', $codes),
            ]);

        if (! $response->successful()) {
            return [];
        }

        $payload = $response->json();
        $data = is_array($payload['data'] ?? null) ? $payload['data'] : [];
        $rates = [];
        foreach ($codes as $code) {
            $value = data_get($data, $code.'.value');
            if (is_numeric($value)) {
                $rates[$code] = round((float) $value, 8);
            }
        }

        return $rates;
    }

    /**
     * @param  list<string>  $codes
     * @return array<string, float>
     */
    private function fetchFromCurrencyLayer(string $base, array $codes): array
    {
        $url = rtrim($this->currencyLayerBaseUrl(), '/').'/live';
        $response = Http::timeout($this->timeoutSeconds())
            ->acceptJson()
            ->get($url, [
                'access_key' => $this->currencyLayerKey(),
                'source' => $base,
                'currencies' => implode(',', $codes),
                'format' => 1,
            ]);

        if (! $response->successful()) {
            return [];
        }

        $payload = $response->json();
        if (! ($payload['success'] ?? false)) {
            return [];
        }

        $quotes = is_array($payload['quotes'] ?? null) ? $payload['quotes'] : [];
        $rates = [];
        foreach ($codes as $code) {
            $key = $base.$code;
            if (isset($quotes[$key]) && is_numeric($quotes[$key])) {
                $rates[$code] = round((float) $quotes[$key], 8);
            }
        }

        return $rates;
    }

    /**
     * @param  list<string>  $codes
     * @return array<string, float>
     */
    private function fetchFromOpenExchangeRates(string $base, array $codes): array
    {
        $response = Http::timeout($this->timeoutSeconds())
            ->acceptJson()
            ->get('https://open.er-api.com/v6/latest/'.urlencode($base));

        if (! $response->successful()) {
            return [];
        }

        $payload = $response->json();
        $ratesData = is_array($payload['rates'] ?? null) ? $payload['rates'] : [];
        $rates = [];
        foreach ($codes as $code) {
            if (isset($ratesData[$code]) && is_numeric($ratesData[$code])) {
                $rates[$code] = round((float) $ratesData[$code], 8);
            }
        }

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

    public function provider(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return (string) ($settings?->currency_provider ?: 'currencyapi');
    }

    private function apiKey(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->currencyapi_api_key ?: config('services.currencyapi.api_key')));
    }

    private function currencyLayerKey(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->currencylayer_api_key ?: config('services.currencylayer.api_key')));
    }

    private function currencyLayerBaseUrl(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->currencylayer_base_url ?: config('services.currencylayer.base_url', 'https://api.currencylayer.com')));
    }

    private function baseUrl(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->currencyapi_base_url ?: config('services.currencyapi.base_url', 'https://api.currencyapi.com/v3')));
    }

    private function timeoutSeconds(): int
    {
        return max(5, (int) config('services.currencyapi.timeout_seconds', 15));
    }

    private function cacheMinutes(): int
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return max(1, (int) ($settings?->currency_cache_minutes ?: config('services.currencyapi.cache_minutes', 30)));
    }

    /**
     * @param  list<string>  $currencies
     */
    private function cacheKey(string $baseCurrency, array $currencies): string
    {
        return 'fx:currencyapi:'.$baseCurrency.':'.sha1(implode(',', $currencies));
    }
}
