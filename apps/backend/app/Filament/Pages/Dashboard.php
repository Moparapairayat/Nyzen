<?php

namespace App\Filament\Pages;

use App\Filament\Widgets\SystemHealthOverview;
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
        return array_values(array_filter(
            parent::getWidgets(),
            fn (mixed $widget): bool => $widget !== SystemHealthOverview::class,
        ));
    }
}
