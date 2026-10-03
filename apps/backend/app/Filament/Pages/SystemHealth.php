<?php

namespace App\Filament\Pages;

use App\Filament\Widgets\SystemHealthOverview;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Pages\Page;
use UnitEnum;

/** A dedicated read-only view of the application's operational health. */
class SystemHealth extends Page
{
    protected static string|BackedEnum|null $navigationIcon = \Filament\Support\Icons\Heroicon::OutlinedHeart;

    protected static string|UnitEnum|null $navigationGroup = 'Team';

    protected static ?string $title = 'System health';

    protected static ?string $slug = 'system-health';

    protected static ?int $navigationSort = 3;

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.system_health');
    }

    public static function canAccess(): bool
    {
        return AdminAudit::may('dashboard');
    }

    /** @return array<class-string> */
    protected function getHeaderWidgets(): array
    {
        return [SystemHealthOverview::class];
    }

    public function getHeaderWidgetsColumns(): int|array
    {
        return 1;
    }
}
