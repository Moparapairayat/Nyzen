<?php

namespace App\Filament\Resources\BankPayouts;

use App\Filament\Resources\BankPayouts\Pages\ListBankPayouts;
use App\Filament\Resources\Payouts\PayoutResource;
use Filament\Support\Icons\Heroicon;
use Illuminate\Database\Eloquent\Builder;

/** Bank-transfer payouts, separated from bill and education settlement work. */
class BankPayoutResource extends PayoutResource
{
    protected static bool $shouldRegisterNavigation = true;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedBuildingLibrary;

    protected static ?string $modelLabel = 'bank payout';

    protected static ?string $slug = 'bank-payouts';

    protected static ?int $navigationSort = 4;

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.bank_payouts');
    }

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->where('type', 'bank_transfer');
    }

    public static function getPages(): array
    {
        return ['index' => ListBankPayouts::route('/')];
    }
}
