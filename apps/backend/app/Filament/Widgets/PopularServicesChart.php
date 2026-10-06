<?php

namespace App\Filament\Widgets;

use App\Filament\Widgets\Concerns\DailySeries;
use App\Models\Transaction;
use Filament\Widgets\ChartWidget;
use Illuminate\Support\Str;

/**
 * Which NyZen services customers use most: transactions by service over the chosen time span.
 */
class PopularServicesChart extends ChartWidget
{
    use DailySeries;

    protected ?string $heading = 'Most used services';

    protected static ?int $sort = 4;

    protected int|string|array $columnSpan = 'full';

    private const SERVICE_NAMES = [
        'virtual_card_fund' => 'Virtual card top-up',
        'virtual_card_issue' => 'Card creation',
        'add_money' => 'Add money',
        'transfer' => 'Send money (P2P)',
        'transfer_receive' => 'Received money',
        'mfs' => 'Mobile wallet (MFS)',
        'bill_pay' => 'Bill payment',
        'bank_transfer' => 'Bank transfer',
        'airtime' => 'Airtime top-up',
        'education_fee' => 'Education fee',
        'usdt_deposit' => 'USDT deposit',
        'currency_convert' => 'Currency convert',
    ];

    private const COLORS = [
        '#007A6C',
        '#2563EB',
        '#7C3AED',
        '#F59E0B',
        '#EC4899',
        '#10B981',
        '#64748B',
        '#06B6D4',
    ];

    protected function getType(): string
    {
        return 'doughnut';
    }

    protected function getData(): array
    {
        $start = now()->subDays($this->days() - 1)->startOfDay();

        /** @var array<string, int> $counts */
        $counts = Transaction::query()
            ->where('created_at', '>=', $start)
            ->whereIn('status', ['success', 'completed'])
            ->selectRaw('type, COUNT(*) as aggregate')
            ->groupBy('type')
            ->orderByDesc('aggregate')
            ->limit(8)
            ->pluck('aggregate', 'type')
            ->map(fn ($val): int => (int) $val)
            ->all();

        if (empty($counts)) {
            // Also inspect pending/processing if no success transactions exist yet in development
            /** @var array<string, int> $counts */
            $counts = Transaction::query()
                ->where('created_at', '>=', $start)
                ->selectRaw('type, COUNT(*) as aggregate')
                ->groupBy('type')
                ->orderByDesc('aggregate')
                ->limit(8)
                ->pluck('aggregate', 'type')
                ->map(fn ($val): int => (int) $val)
                ->all();
        }

        $labels = array_map(
            fn (string $type): string => self::SERVICE_NAMES[$type] ?? Str::headline($type),
            array_keys($counts),
        );

        $colors = array_slice(self::COLORS, 0, count($counts));

        return [
            'datasets' => [
                [
                    'label' => 'Transactions',
                    'data' => array_values($counts),
                    'backgroundColor' => $colors,
                ],
            ],
            'labels' => $labels,
        ];
    }
}
