<?php

namespace App\Filament\Pages;

use App\Filament\Widgets\GrowthChart;
use App\Filament\Widgets\MoneyChart;
use App\Filament\Widgets\OperationsOverview;
use App\Filament\Widgets\PopularServicesChart;
use Filament\Pages\Dashboard as BaseDashboard;

class Dashboard extends BaseDashboard
{
    protected static ?string $navigationLabel = 'Dashboard';

    protected static ?string $title = 'Overview & Analytics';

    public function getColumns(): int|array
    {
        return 2;
    }

    public function getWidgets(): array
    {
        return [
            OperationsOverview::class,
            GrowthChart::class,
            MoneyChart::class,
            PopularServicesChart::class,
        ];
    }
}
