<?php

namespace App\Filament\Widgets;

use App\Models\FxQuote;
use App\Services\WalletCurrencyService;
use App\Support\AdminAudit;
use Filament\Widgets\StatsOverviewWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;

/**
 * Live exchange rate indicators, active profit spread, and conversion stats for admins.
 */
class FxRatesOverviewWidget extends StatsOverviewWidget
{
    public static function canView(): bool
    {
        return AdminAudit::may('app.manage') || AdminAudit::may('audit.view');
    }

    protected function getStats(): array
    {
        $currencyService = app(WalletCurrencyService::class);
        $spreadPercent = (float) config('fx.spread_percent', 0.50);
        $manualMode = (bool) config('fx.manual_mode', false);

        $usdBdtRate = $currencyService->rate('USD', 'BDT');
        $customerBdtFromUsd = round($usdBdtRate * (1 - ($spreadPercent / 100)), 2);

        $conversionsCount = FxQuote::query()->where('status', FxQuote::STATUS_CONVERTED)->count();
        $totalSpreadUsd = round((float) FxQuote::query()
            ->where('status', FxQuote::STATUS_CONVERTED)
            ->where('to_currency', 'USD')
            ->sum('spread_minor') / 100, 2);

        return [
            Stat::make('USD ↔ BDT Rate', number_format($usdBdtRate, 2).' ৳')
                ->description('Customer buys at: '.number_format($customerBdtFromUsd, 2).' ৳ (after '.$spreadPercent.'% spread)')
                ->color('primary'),

            Stat::make('FX Spread Margin', number_format($spreadPercent, 2).'%')
                ->description('NyZen margin on every currency swap')
                ->color('warning'),

            Stat::make('Rate Feed Mode', $manualMode ? 'Manual Admin Override' : 'Live Provider Feed')
                ->description($manualMode ? 'Fixed rates set in Fees & limits' : 'Live rates from CurrencyAPI')
                ->color($manualMode ? 'warning' : 'success'),

            Stat::make('Completed Swaps', number_format($conversionsCount))
                ->description($totalSpreadUsd > 0 ? 'Spread booked: $'.number_format($totalSpreadUsd, 2) : 'Quotes converted by users')
                ->color('success'),
        ];
    }
}
