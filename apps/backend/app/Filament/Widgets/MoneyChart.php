<?php

namespace App\Filament\Widgets;

use App\Filament\Widgets\Concerns\DailySeries;
use App\Models\Transaction;
use Filament\Widgets\ChartWidget;

/** Money moved a day in dollars and USDT (in and out), and what NyZen earned in fees. */
class MoneyChart extends ChartWidget
{
    use DailySeries;

    protected ?string $heading = 'Money moved and fees earned';

    protected static ?int $sort = 3;

    protected function getType(): string
    {
        return 'bar';
    }

    protected function getData(): array
    {
        $done = fn () => Transaction::query()->whereIn('status', ['success', 'completed']);

        return [
            'datasets' => [
                [
                    'label' => 'USD moved',
                    'data' => $this->perDay($done()->where('currency', 'USD'), 'SUM(ABS(amount))'),
                    'backgroundColor' => 'rgba(0,122,108,0.75)',
                ],
                [
                    'label' => 'USDT moved',
                    'data' => $this->perDay($done()->where('currency', 'USDT'), 'SUM(ABS(amount))'),
                    'backgroundColor' => 'rgba(38,161,123,0.45)',
                ],
                [
                    'label' => 'Fees earned (USD and USDT)',
                    // A card's issue fee is a transaction of its own, not a fee on another one.
                    'data' => $this->perDay($done()->whereIn('currency', ['USD', 'USDT']), "SUM(fee + CASE WHEN type = 'virtual_card_issue' THEN ABS(amount) ELSE 0 END)"),
                    'backgroundColor' => 'rgba(245,158,11,0.85)',
                    'type' => 'line',
                    'borderColor' => '#F59E0B',
                ],
            ],
            'labels' => $this->labels(),
        ];
    }
}
