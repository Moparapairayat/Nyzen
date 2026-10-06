<?php

namespace App\Filament\Resources\LedgerAccounts;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\LedgerAccounts\Pages\ListLedgerAccounts;
use App\Models\LedgerAccount;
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

/** Double-entry bookkeeping accounts: system assets, liabilities, transit, and customer balances. */
class LedgerAccountResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = LedgerAccount::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedScale;

    protected static string|UnitEnum|null $navigationGroup = 'Treasury & Ledger';

    protected static ?string $navigationLabel = 'Ledger accounts';

    protected static ?string $modelLabel = 'ledger account';

    protected static ?string $slug = 'ledger-accounts';

    protected static ?int $navigationSort = 1;

    protected static ?string $recordTitleAttribute = 'code';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'asc')
            ->columns([
                TextColumn::make('code')->label('Account Code')->searchable()->copyable()->fontFamily('mono'),
                TextColumn::make('purpose')->label('Purpose')->badge()->color('gray'),
                TextColumn::make('kind')->badge()
                    ->color(fn (string $state): string => match ($state) {
                        LedgerAccount::KIND_SYSTEM => 'primary',
                        default => 'gray',
                    }),
                TextColumn::make('currency')->badge()->color('info'),
                TextColumn::make('balance')->label('Current Balance')
                    ->state(fn (LedgerAccount $acc): string => number_format($acc->balance_minor / 100, 2).' '.$acc->currency)
                    ->color(fn (LedgerAccount $acc): string => $acc->balance_minor >= 0 ? 'success' : 'danger'),
                TextColumn::make('normal_balance')->label('Normal Side')->badge()->color('gray'),
                TextColumn::make('user.name')->label('Owner')
                    ->placeholder('System')
                    ->url(fn (LedgerAccount $acc): ?string => $acc->user_id ? CustomerResource::getUrl('view', ['record' => $acc->user_id]) : null),
                TextColumn::make('updated_at')->label('Last Movement')->dateTime()->sortable(),
            ])
            ->filters([
                SelectFilter::make('kind')->options([
                    LedgerAccount::KIND_SYSTEM => 'System Account',
                    LedgerAccount::KIND_USER => 'Customer Account',
                ]),
                SelectFilter::make('currency')->options(fn (): array => LedgerAccount::query()->distinct()->pluck('currency', 'currency')->all()),
                SelectFilter::make('purpose')->options(fn (): array => LedgerAccount::query()->distinct()->pluck('purpose', 'purpose')->all()),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (LedgerAccount $acc): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('code')->label('Account Code')->state($acc->code)->fontFamily('mono'),
                            TextEntry::make('kind')->label('Account Kind')->state(strtoupper($acc->kind)),
                            TextEntry::make('purpose')->label('Purpose / Role')->state($acc->purpose),
                            TextEntry::make('currency')->label('Currency')->state($acc->currency),
                            TextEntry::make('balance')->label('Exact Balance')->state(number_format($acc->balance_minor / 100, 2).' '.$acc->currency),
                            TextEntry::make('normal_balance')->label('Normal Balance Side')->state(strtoupper($acc->normal_balance)),
                            TextEntry::make('allow_negative')->label('Allows Overdraft?')->state($acc->allow_negative ? 'Yes' : 'No (Strict Guard)'),
                            TextEntry::make('owner')->label('Linked Customer')->state($acc->user?->name ?? 'System Treasury'),
                            TextEntry::make('postings_count')->label('Total Journal Movements')->state($acc->postings()->count().' postings recorded'),
                        ]),
                    ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListLedgerAccounts::route('/'),
        ];
    }
}

