<?php

namespace App\Filament\Resources\StatementIssues;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\StatementIssues\Pages\ListStatementIssues;
use App\Models\StatementIssue;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\DatePicker;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\Filter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

/** Officially issued, tamper-proof customer account statements and proof-of-funds. */
class StatementIssueResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = StatementIssue::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedDocumentCheck;

    protected static string|UnitEnum|null $navigationGroup = 'Treasury & Ledger';

    protected static ?string $navigationLabel = 'Statements issued';

    protected static ?string $modelLabel = 'statement issued';

    protected static ?string $slug = 'statements';

    protected static ?int $navigationSort = 4;

    protected static ?string $recordTitleAttribute = 'statement_no';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('created_at')->label('Issued When')->dateTime()->sortable(),
                TextColumn::make('statement_no')->label('Statement No.')->searchable()->copyable()->fontFamily('mono'),
                TextColumn::make('user.name')->label('Customer')
                    ->url(fn (StatementIssue $st): ?string => $st->user_id ? CustomerResource::getUrl('view', ['record' => $st->user_id]) : null),
                TextColumn::make('currency')->badge()->color('info'),
                TextColumn::make('period')->label('Period')
                    ->state(fn (StatementIssue $st): string => $st->period_start->format('d M Y').' — '.$st->period_end->format('d M Y')),
                TextColumn::make('closing_balance')->label('Closing Balance')
                    ->state(fn (StatementIssue $st): string => number_format((float) $st->closing_balance, 2).' '.$st->currency)
                    ->color('success'),
                TextColumn::make('transaction_count')->label('Transactions')->badge()->color('gray'),
                TextColumn::make('seal')->label('Tamper-proof Seal')->copyable()->fontFamily('mono')->limit(12),
            ])
            ->filters([
                Filter::make('created_at')->schema([
                    DatePicker::make('from'),
                    DatePicker::make('until'),
                ])->query(fn (Builder $query, array $data): Builder => $query
                    ->when($data['from'] ?? null, fn (Builder $q, $date) => $q->whereDate('created_at', '>=', $date))
                    ->when($data['until'] ?? null, fn (Builder $q, $date) => $q->whereDate('created_at', '<=', $date))),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Verify & Inspect')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (StatementIssue $st): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('statement_no')->label('Statement Certificate')->state($st->statement_no)->fontFamily('mono'),
                            TextEntry::make('issued_at')->state($st->created_at?->toDayDateTimeString()),
                            TextEntry::make('customer')->label('Account Holder')->state($st->user?->name ?? '—'),
                            TextEntry::make('currency')->label('Denominated Currency')->state($st->currency),
                            TextEntry::make('opening_balance')->state(number_format((float) $st->opening_balance, 2).' '.$st->currency),
                            TextEntry::make('closing_balance')->state(number_format((float) $st->closing_balance, 2).' '.$st->currency),
                            TextEntry::make('money_in')->label('Total Deposits / In')->state('+'.number_format((float) $st->money_in, 2).' '.$st->currency),
                            TextEntry::make('money_out')->label('Total Outflows')->state('−'.number_format((float) $st->money_out, 2).' '.$st->currency),
                            TextEntry::make('seal')->label('HMAC-SHA256 Digital Verification Seal')->state($st->seal)->fontFamily('mono')->columnSpanFull(),
                        ]),
                    ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListStatementIssues::route('/'),
        ];
    }
}

