<?php

namespace App\Filament\Resources\UsdtDepositAddresses;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\UsdtDepositAddresses\Pages\ListUsdtDepositAddresses;
use App\Models\UsdtDepositAddress;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/**
 * Customers' USDT deposit addresses. ZiiroPay makes each one in the customer's own sub-account,
 * which is the only place a deposit can be confirmed, so they are never added by hand.
 */
class UsdtDepositAddressResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = UsdtDepositAddress::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedQrCode;

    protected static string|UnitEnum|null $navigationGroup = 'Treasury & Ledger';

    protected static ?string $modelLabel = 'USDT deposit address';

    protected static ?string $slug = 'usdt-deposit-addresses';

    protected static ?int $navigationSort = 3;

    protected static ?string $recordTitleAttribute = 'address';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.usdt_deposit_addresses');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('created_at')->label('Added')->dateTime()->sortable(),
                TextColumn::make('address')->label('Wallet Address')->searchable()->copyable(),
                TextColumn::make('network')->badge()->color('primary'),
                TextColumn::make('mode')->badge()->color(fn (string $state): string => $state === 'live' ? 'success' : 'warning'),
                TextColumn::make('user.name')->label('Customer')
                    ->url(fn (UsdtDepositAddress $addr): ?string => $addr->user_id ? CustomerResource::getUrl('view', ['record' => $addr->user_id]) : null),
                TextColumn::make('sub_id')->label('ZiiroPay sub-account')->copyable()->placeholder('—')->toggleable(),
                TextColumn::make('deposits_count')->counts('deposits')->label('Deposits')->badge()->color('success'),
                TextColumn::make('last_checked_at')->label('Last Checked')->dateTime()->placeholder('Never'),
            ])
            ->filters([
                SelectFilter::make('network')->options(['TRC20' => 'TRON (TRC20)', 'BEP20' => 'BNB Smart Chain (BEP20)', 'SOL' => 'Solana', 'POLYGON' => 'Polygon']),
                SelectFilter::make('mode')->options(['live' => 'Live', 'sandbox' => 'Sandbox']),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (UsdtDepositAddress $addr): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('address')->label('Address')->state($addr->address)->copyable(),
                            TextEntry::make('network')->state($addr->network),
                            TextEntry::make('mode')->state(strtoupper($addr->mode)),
                            TextEntry::make('sub_id')->label('ZiiroPay sub-account')->state($addr->sub_id ?? '—')->copyable(),
                            TextEntry::make('customer')->label('Customer')->state($addr->user?->name ?? '—'),
                            TextEntry::make('created')->state($addr->created_at?->toDayDateTimeString()),
                            TextEntry::make('total_deposits')->label('Deposits Received')->state($addr->deposits()->count().' deposit transaction(s)'),
                        ]),
                    ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListUsdtDepositAddresses::route('/'),
        ];
    }
}
