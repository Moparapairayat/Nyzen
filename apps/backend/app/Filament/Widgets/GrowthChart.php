<?php

namespace App\Filament\Widgets;

use App\Filament\Widgets\Concerns\DailySeries;
use App\Models\KycSubmission;
use App\Models\User;
use Filament\Widgets\ChartWidget;

/** New customers a day, and how many of them finished their identity check. */
class GrowthChart extends ChartWidget
{
    use DailySeries;

    protected ?string $heading = 'New customers';

    protected static ?int $sort = 2;

    protected function getType(): string
    {
        return 'line';
    }

    protected function getData(): array
    {
        return [
            'datasets' => [
                [
                    'label' => 'Joined',
                    'data' => $this->perDay(User::query()),
                    'borderColor' => '#007A6C',
                    'backgroundColor' => 'rgba(0,122,108,0.12)',
                    'fill' => true,
                    'tension' => 0.35,
                ],
                [
                    'label' => 'Identity approved',
                    'data' => $this->perDay(KycSubmission::query()->where('status', 'approved'), column: 'reviewed_at'),
                    'borderColor' => '#6366F1',
                    'tension' => 0.35,
                ],
            ],
            'labels' => $this->labels(),
        ];
    }
}
