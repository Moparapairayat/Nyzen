<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserAppPreference;
use App\Models\Wallet;

class WalletCurrencyService
{
    public function __construct(
        private readonly CurrencyApiService $currencyApi,
    ) {}

    /**
     * @var array<string, array<string, mixed>>
     */
    private const WALLET_CURRENCIES = [
        'USD' => [
            'name' => 'US Dollar',
            'symbol' => '$',
            'usd_rate' => 1.0,
            'country_code' => 'US',
            'country_name' => 'United States',
            'account_title' => 'USD Account',
            'account_subtitle' => 'Receive USD payments with US account details.',
            'account_badge' => 'Popular',
            'bank_name' => 'Community Bank',
            'bank_address' => '225 Liberty Street, New York, NY 10281, United States',
            'account_type' => 'Checking',
            'swift_code' => 'CMNBUS33',
            'account_setup_fee' => 12.0,
            'account_monthly_fee' => 3.0,
            'account_transfer_fee_label' => 'From 1%',
        ],
        // A dollar stablecoin, received on several networks into one balance and pinned one to
        // one to the US dollar. Not an ISO currency: it never goes to the rate provider.
        'USDT' => [
            'name' => 'Tether USD',
            'symbol' => 'USDT',
            'usd_rate' => 1.0,
            'country_code' => '',
            'country_name' => 'Stablecoin',
        ],
        // Kept for rates only (bank transfers paid out in euros); not a wallet anyone holds.
        'EUR' => [
            'name' => 'Euro',
            'symbol' => 'EUR',
            'usd_rate' => 0.92,
            'country_code' => 'EU',
            'country_name' => 'Euro Area',
        ],
        'GBP' => [
            'name' => 'British Pound',
            'symbol' => 'GBP',
            'usd_rate' => 0.79,
            'country_code' => 'GB',
            'country_name' => 'United Kingdom',
            'account_title' => 'GBP Account',
            'account_subtitle' => 'Receive GBP payments with UK account details.',
            'bank_name' => 'Royal Bank',
            'bank_address' => '250 Bishopsgate, London EC2M 4AA, United Kingdom',
            'account_type' => 'Current',
            'swift_code' => 'RBKUGB2L',
            'account_setup_fee' => 10.0,
            'account_monthly_fee' => 2.5,
            'account_transfer_fee_label' => 'From 1%',
        ],
        'BDT' => [
            'name' => 'Bangladeshi Taka',
            'symbol' => 'BDT',
            'usd_rate' => 121.0,
            'country_code' => 'BD',
            'country_name' => 'Bangladesh',
            'account_title' => 'BDT Account',
            'account_subtitle' => 'Receive BDT payments with Bangladesh account details.',
            'bank_name' => 'Dhaka Bank',
            'bank_address' => '14 Gulshan Avenue, Dhaka 1212, Bangladesh',
            'account_type' => 'Current',
            'swift_code' => 'DHAKBDDH',
            'account_setup_fee' => 500.0,
            'account_monthly_fee' => 99.0,
            'account_transfer_fee_label' => 'From 1%',
        ],
    ];

    /**
     * @var list<string>
     */
    private const BANK_ACCOUNT_CURRENCIES = ['USD', 'GBP', 'BDT'];

    /**
     * The balances a customer can hold, in the order the app shows them.
     *
     * @var list<string>
     */
    private const WALLET_CODES = ['USD', 'USDT', 'GBP', 'BDT'];

    /** Pinned to the dollar rather than priced by the rate provider. */
    private const STABLECOINS = ['USDT' => 1.0];

    /**
     * @return list<string>
     */
    public function supportedWalletCodes(): array
    {
        return self::WALLET_CODES;
    }

    /**
     * The real currencies to price: every wallet and payout currency, without stablecoins.
     *
     * @return list<string>
     */
    public function rateCodes(): array
    {
        return array_values(array_diff(array_keys(self::WALLET_CURRENCIES), array_keys(self::STABLECOINS)));
    }

    /**
     * @return list<string>
     */
    public function supportedBankAccountCodes(): array
    {
        return self::BANK_ACCOUNT_CURRENCIES;
    }

    public function normalizeWalletCurrency(?string $currency, string $default = 'USD'): string
    {
        $normalized = strtoupper(trim((string) $currency));
        if (array_key_exists($normalized, self::WALLET_CURRENCIES)) {
            return $normalized;
        }

        $fallback = strtoupper(trim($default));

        return array_key_exists($fallback, self::WALLET_CURRENCIES) ? $fallback : 'USD';
    }

    public function isSupportedWalletCurrency(?string $currency): bool
    {
        return in_array(strtoupper(trim((string) $currency)), self::WALLET_CODES, true);
    }

    public function isSupportedBankAccountCurrency(?string $currency): bool
    {
        return in_array($this->normalizeWalletCurrency($currency), self::BANK_ACCOUNT_CURRENCIES, true);
    }

    public function activeWalletCurrency(User $user, ?string $requestedCurrency = null): string
    {
        if ($this->isSupportedWalletCurrency($requestedCurrency)) {
            return $this->normalizeWalletCurrency($requestedCurrency);
        }

        $storedPreference = strtoupper((string) UserAppPreference::query()
            ->where('user_id', $user->id)
            ->value('currency'));

        if ($this->isSupportedWalletCurrency($storedPreference)) {
            return $storedPreference;
        }

        $existingCurrency = (string) Wallet::query()
            ->where('user_id', $user->id)
            ->whereIn('currency', self::WALLET_CODES)
            ->orderByDesc('id')
            ->value('currency');

        return $this->isSupportedWalletCurrency($existingCurrency) ? strtoupper($existingCurrency) : 'USD';
    }

    public function rate(string $fromCurrency, string $toCurrency): float
    {
        $from = $this->normalizeWalletCurrency($fromCurrency);
        $to = $this->normalizeWalletCurrency($toCurrency);

        if ($from === $to) {
            return 1.0;
        }

        $rates = $this->usdRates();
        $fromRate = (float) ($rates[$from] ?? (self::WALLET_CURRENCIES[$from]['usd_rate'] ?? 1.0));
        $toRate = (float) ($rates[$to] ?? (self::WALLET_CURRENCIES[$to]['usd_rate'] ?? 1.0));

        if ($fromRate <= 0 || $toRate <= 0) {
            return 1.0;
        }

        return round($toRate / $fromRate, 8);
    }

    public function convert(float $amount, string $fromCurrency, string $toCurrency): float
    {
        return round($amount * $this->rate($fromCurrency, $toCurrency), 2);
    }

    public function isManualMode(): bool
    {
        if ((bool) config('fx.manual_mode', false)) {
            return true;
        }

        $settings = \App\Models\ProviderSetting::resolve();

        return (bool) ($settings?->fx_manual_mode ?? false);
    }

    public function manualBdtRate(): float
    {
        $configRate = (float) config('fx.rates.bdt', 0);
        if ($configRate > 0) {
            return $configRate;
        }

        $settings = \App\Models\ProviderSetting::resolve();

        return (float) ($settings?->fx_rate_bdt ?? 0);
    }

    public function fxStatus(): array
    {
        $settings = \App\Models\ProviderSetting::resolve();
        $provider = $settings?->currency_provider ?: $this->currencyApi->provider();
        $manual = $this->isManualMode();
        $baseCurrency = $this->currencyApi->baseCurrency();

        return [
            'provider' => $provider,
            'configured' => $manual || $this->currencyApi->isConfigured(),
            'base_currency' => $baseCurrency,
            'mode' => $manual ? 'manual' : ($this->currencyApi->isConfigured() ? 'live' : 'fallback'),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function walletCurrencyOptions(string $displayCurrency = 'USD'): array
    {
        $display = $this->normalizeWalletCurrency($displayCurrency);

        return collect(self::WALLET_CODES)
            ->mapWithKeys(fn (string $code): array => [$code => self::WALLET_CURRENCIES[$code]])
            ->map(function (array $meta, string $code) use ($display): array {
                return [
                    'code' => $code,
                    'name' => (string) ($meta['name'] ?? $code),
                    'symbol' => (string) ($meta['symbol'] ?? $code),
                    'country_code' => (string) ($meta['country_code'] ?? ''),
                    'country_name' => (string) ($meta['country_name'] ?? ''),
                    'rate_to_display' => $this->rate($code, $display),
                    'display_currency' => $display,
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function bankAccountOptions(): array
    {
        return collect(self::BANK_ACCOUNT_CURRENCIES)
            ->map(function (string $code): array {
                $meta = self::WALLET_CURRENCIES[$code] ?? [];

                return [
                    'id' => strtolower($code),
                    'currency' => $code,
                    'title' => (string) ($meta['account_title'] ?? ($code.' Account')),
                    'subtitle' => (string) ($meta['account_subtitle'] ?? ('Receive '.$code.' transfers.')),
                    'badge' => $meta['account_badge'] ?? null,
                    'country_code' => (string) ($meta['country_code'] ?? ''),
                    'country' => (string) ($meta['country_name'] ?? ''),
                    'bank_name' => (string) ($meta['bank_name'] ?? 'Partner Bank'),
                    'bank_address' => (string) ($meta['bank_address'] ?? 'Global banking corridor'),
                    'account_type' => (string) ($meta['account_type'] ?? 'Checking'),
                    'setup_fee' => round((float) ($meta['account_setup_fee'] ?? 0), 2),
                    'monthly_fee' => round((float) ($meta['account_monthly_fee'] ?? 0), 2),
                    'transfer_fee_label' => (string) ($meta['account_transfer_fee_label'] ?? 'From 1%'),
                ];
            })
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    public function bankAccountTemplate(string $currency): array
    {
        $resolved = $this->normalizeWalletCurrency($currency);
        $meta = self::WALLET_CURRENCIES[$resolved] ?? [];

        return [
            'currency' => $resolved,
            'country_code' => (string) ($meta['country_code'] ?? ''),
            'country' => (string) ($meta['country_name'] ?? ''),
            'bank_name' => (string) ($meta['bank_name'] ?? 'Partner Bank'),
            'bank_address' => (string) ($meta['bank_address'] ?? 'Global banking corridor'),
            'account_type' => (string) ($meta['account_type'] ?? 'Checking'),
            'swift_code' => (string) ($meta['swift_code'] ?? ''),
            'title' => (string) ($meta['account_title'] ?? ($resolved.' Account')),
            'subtitle' => (string) ($meta['account_subtitle'] ?? ('Receive '.$resolved.' transfers.')),
            'setup_fee' => round((float) ($meta['account_setup_fee'] ?? 0), 2),
            'monthly_fee' => round((float) ($meta['account_monthly_fee'] ?? 0), 2),
            'transfer_fee_label' => (string) ($meta['account_transfer_fee_label'] ?? 'From 1%'),
        ];
    }

    /**
     * @return array{
     *   active_currency:string,
     *   total_balance:float,
     *   wallets:list<array<string, mixed>>,
     *   supported_currencies:list<array<string, mixed>>
     * }
     */
    public function summarizeWallets(User $user, ?string $displayCurrency = null): array
    {
        $activeCurrency = $this->activeWalletCurrency($user, $displayCurrency);
        $wallets = Wallet::query()
            ->where('user_id', $user->id)
            ->get()
            ->keyBy(fn (Wallet $wallet): string => strtoupper((string) $wallet->currency));

        $walletPayload = collect($this->supportedWalletCodes())
            ->map(function (string $code) use ($wallets, $activeCurrency): array {
                /** @var Wallet|null $wallet */
                $wallet = $wallets->get($code);
                $balance = round((float) ($wallet?->balance ?? 0), 2);

                return [
                    'id' => $wallet?->id,
                    'currency' => $code,
                    'available_balance' => $balance,
                    'current_balance' => $balance,
                    'ledger_balance' => $balance,
                    'balance' => $balance,
                    'display_balance' => $this->convert($balance, $code, $activeCurrency),
                    'rate_to_active' => $this->rate($code, $activeCurrency),
                    'status' => (string) ($wallet?->status ?? 'inactive'),
                    'is_active' => $code === $activeCurrency,
                    'is_enabled' => true,
                ];
            })
            ->values()
            ->all();

        $totalBalance = round((float) collect($walletPayload)->sum('display_balance'), 2);

        return [
            'active_currency' => $activeCurrency,
            'total_balance' => $totalBalance,
            'wallets' => $walletPayload,
            'supported_currencies' => $this->walletCurrencyOptions($activeCurrency),
            'fx' => $this->fxStatus(),
        ];
    }

    /**
     * @return array<string, float>
     */
    private function usdRates(): array
    {
        $rates = [];

        if ($this->isManualMode()) {
            $rates = collect(self::WALLET_CURRENCIES)
                ->mapWithKeys(fn (array $meta, string $code): array => [
                    $code => (float) ($meta['usd_rate'] ?? 1.0),
                ])
                ->merge(self::STABLECOINS)
                ->all();

            $manualBdt = $this->manualBdtRate();
            if ($manualBdt > 0) {
                $rates['BDT'] = $manualBdt;
            }

            return $rates;
        }

        try {
            $liveRates = $this->currencyApi->latestRates($this->rateCodes(), 'USD');
            if ($liveRates !== []) {
                return array_merge($liveRates, self::STABLECOINS);
            }
        } catch (\Throwable) {
            // Fallback to bundled static rates when provider is unavailable.
        }

        $fallbackRates = collect(self::WALLET_CURRENCIES)
            ->mapWithKeys(fn (array $meta, string $code): array => [
                $code => (float) ($meta['usd_rate'] ?? 1.0),
            ])
            ->merge(self::STABLECOINS)
            ->all();

        $manualBdt = $this->manualBdtRate();
        if ($manualBdt > 0) {
            $fallbackRates['BDT'] = $manualBdt;
        }

        return $fallbackRates;
    }
}
