<?php

namespace App\Filament\Resources\BillPayouts;

use App\Filament\Resources\BillPayouts\Pages\ListBillPayouts;
use App\Filament\Resources\Payouts\PayoutResource;
use Filament\Support\Icons\Heroicon;
use Illuminate\Database\Eloquent\Builder;

/** Utility and bill-payment payouts, separated for the operations team. */
class BillPayoutResource extends PayoutResource
{
    protected static bool $shouldRegisterNavigation = true;

    protected static string|\BackedEnum|null $navigationIcon = Heroicon::OutlinedDocumentText;

    protected static ?string $modelLabel = 'bill payout';

    protected static ?string $slug = 'bill-payouts';

    protected static ?int $navigationSort = 5;

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.bill_payouts');
    }

    public static function getEloquentQuery(): Builder
    {
        return parent::getEloquentQuery()->where('type', 'bill_pay');
    }

    public static function getPages(): array
    {
        return ['index' => ListBillPayouts::route('/')];
    }
}
