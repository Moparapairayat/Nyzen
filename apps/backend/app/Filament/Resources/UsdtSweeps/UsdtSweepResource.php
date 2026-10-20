<?php

namespace App\Filament\Resources\UsdtSweeps;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\UsdtSweeps\Pages\ListUsdtSweeps;
use App\Models\UsdtSweep;
use App\Support\UsdtNetworks;
use BackedEnum;
use Filament\Resources\Resource;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/**
 * USDT moved from customers' sub-accounts to the main ZiiroPay account, which pays for cards.
 * Turned on, and the least moved at a time, in Fees & Limits.
 */
class UsdtSweepResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = UsdtSweep::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedArrowsRightLeft;

    protected static string|UnitEnum|null $navigationGroup = 'Treasury & Ledger';

    protected static ?string $navigationLabel = 'USDT to main account';

    protected static ?string $modelLabel = 'USDT move';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function canCreate(): bool
    {
        return false;
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('id')->label('#'),
                TextColumn::make('user.name')->label('From the sub-account of')
                    ->description(fn (UsdtSweep $record): string => $record->sub_id)
                    ->searchable(),
                TextColumn::make('amount')->label('Moved')
                    ->formatStateUsing(fn ($state): string => number_format((float) $state, 2).' USDT')
                    ->description(fn (UsdtSweep $record): string => 'ZiiroPay fee '.($record->provider_fee === null ? '–' : number_format((float) $record->provider_fee, 2))),
                TextColumn::make('network')->formatStateUsing(fn (string $state): string => UsdtNetworks::name($state)),
                TextColumn::make('status')->badge()
                    ->color(fn (string $state): string => match ($state) {
                        UsdtSweep::COMPLETED => 'success',
                        UsdtSweep::SUBMITTED => 'info',
                        default => 'danger',
                    }),
                TextColumn::make('failure_reason')->label('Why not')->wrap()->limit(90)->placeholder('—'),
                TextColumn::make('tx_hash')->label('Hash')->limit(16)->copyable()
                    ->url(fn (UsdtSweep $record): ?string => $record->tx_hash ? UsdtNetworks::explorerUrl($record->network, $record->tx_hash) : null, shouldOpenInNewTab: true),
                TextColumn::make('created_at')->label('When')->since(),
            ])
            ->filters([
                SelectFilter::make('status')->options([
                    UsdtSweep::SUBMITTED => 'Submitted',
                    UsdtSweep::COMPLETED => 'Completed',
                    UsdtSweep::FAILED => 'Failed',
                ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListUsdtSweeps::route('/'),
        ];
    }
}
