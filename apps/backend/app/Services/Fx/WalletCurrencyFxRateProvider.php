<?php

namespace App\Services\Fx;

use App\Contracts\FxRateProvider;
use App\Services\WalletCurrencyService;

/**
 * Rates from the existing currency service: live from currencyapi when it is
 * configured and reachable, otherwise the bundled fallback rates.
 */
class WalletCurrencyFxRateProvider implements FxRateProvider
{
    public function __construct(private readonly WalletCurrencyService $currencies) {}

    public function midRate(string $from, string $to): string
    {
        // The provider returns a float rounded to 8 places; it becomes a fixed
        // decimal string here and stays one from then on.
        return number_format($this->currencies->rate($from, $to), 8, '.', '');
    }
}
