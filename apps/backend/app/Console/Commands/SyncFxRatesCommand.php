<?php

namespace App\Console\Commands;

use App\Services\CurrencyApiService;
use App\Services\WalletCurrencyService;
use Illuminate\Console\Command;

class SyncFxRatesCommand extends Command
{
    protected $signature = 'fx:sync {--force : Clear cached rates before syncing}';

    protected $description = 'Warm the live FX cache from currencyapi.';

    public function handle(CurrencyApiService $currencyApi, WalletCurrencyService $currencies): int
    {
        if (! $currencyApi->isConfigured()) {
            $this->warn('currencyapi is not configured. Using fallback static rates.');

            return self::SUCCESS;
        }

        $codes = $currencies->supportedWalletCodes();
        if ($this->option('force')) {
            $currencyApi->clearCache($codes, 'USD');
        }

        $rates = $currencyApi->latestRates($codes, 'USD', (bool) $this->option('force'));
        $this->info('FX rates synced from currencyapi.');
        foreach ($rates as $code => $rate) {
            $this->line(sprintf('%s => %s', $code, number_format((float) $rate, 8, '.', '')));
        }

        return self::SUCCESS;
    }
}
