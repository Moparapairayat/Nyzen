<?php

namespace App\Filament\Resources\EducationPayouts;

use App\Filament\Resources\EducationPayouts\Pages\ListEducationPayouts;
use App\Filament\Resources\Payouts\PayoutResource;
use Filament\Support\Icons\Heroicon;
use Illuminate\Database\Eloquent\Builder;

/** School and education-fee payouts, separated from other settlement queues. */
class EducationPayoutResource extends PayoutResource
{
    protected static bool $shouldRegisterNavigation = true;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedAcademicCap;

    protected static ?string $modelLabel = 'school payout';

    protected static ?string $slug = 'school-payouts';

    protected static ?int $navigationSort = 6;

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.school_payouts');
    }

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->where('type', 'education_fee');
    }

    public static function getPages(): array
    {
        return ['index' => ListEducationPayouts::route('/')];
    }
}
