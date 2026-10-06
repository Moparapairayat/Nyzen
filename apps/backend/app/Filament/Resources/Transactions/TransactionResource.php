<?php

namespace App\Filament\Resources\Transactions;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\Transactions\Pages\ListTransactions;
use App\Models\Transaction;
use App\Support\AdminAudit;
use App\Support\CardDataScrubber;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\DatePicker;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\Filter;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

/** Every wallet transaction, to find one by reference, customer, kind, state or date. Read only. */
class TransactionResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = Transaction::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedArrowsRightLeft;

    protected static string|UnitEnum|null $navigationGroup = 'Customers';

    protected static ?string $navigationLabel = 'Transactions';

    protected static ?string $modelLabel = 'transaction';

    protected static ?string $slug = 'transactions';

    protected static ?int $navigationSort = 2;

    protected static ?string $recordTitleAttribute = 'tx_ref';

    public static function getGloballySearchableAttributes(): array
    {
        return ['tx_ref'];
    }

    public static function getGlobalSearchResultDetails(\Illuminate\Database\Eloquent\Model $record): array
    {
        /** @var Transaction $record */
        return [
            'Amount' => ($record->direction === 'credit' ? '+' : '−').number_format(abs((float) $record->amount), 2).' '.$record->currency,
            'Status' => strtoupper((string) $record->status),
            'Customer' => $record->user?->name ?? '—',
        ];
    }

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('created_at')->label('When')->dateTime()->sortable(),
                TextColumn::make('tx_ref')->label('Reference')->searchable()->copyable(),
                TextColumn::make('user.name')->label('Customer')
                    ->url(fn (Transaction $tx): ?string => $tx->user_id ? CustomerResource::getUrl('view', ['record' => $tx->user_id]) : null),
                TextColumn::make('type')->badge()->color('gray'),
                TextColumn::make('amount')->label('Amount')
                    ->state(fn (Transaction $tx): string => ($tx->direction === 'credit' ? '+' : '−').number_format(abs((float) $tx->amount), 2).' '.$tx->currency)
                    ->color(fn (Transaction $tx): string => $tx->direction === 'credit' ? 'success' : 'gray'),
                TextColumn::make('fee')->state(fn (Transaction $tx): string => (float) $tx->fee > 0 ? number_format((float) $tx->fee, 2) : '-'),
                TextColumn::make('status')->badge()
                    ->color(fn (?string $state): string => match (strtolower((string) $state)) {
                        'success', 'completed' => 'success',
                        'pending', 'processing', 'pending_review' => 'warning',
                        'failed', 'refunded', 'reversed', 'rejected' => 'danger',
                        default => 'gray',
                    }),
            ])
            ->filters([
                SelectFilter::make('type')->options(fn (): array => Transaction::query()->distinct()->orderBy('type')->pluck('type', 'type')->all()),
                SelectFilter::make('status')->options(fn (): array => Transaction::query()->distinct()->orderBy('status')->pluck('status', 'status')->all()),
                SelectFilter::make('currency')->options(fn (): array => Transaction::query()->distinct()->orderBy('currency')->pluck('currency', 'currency')->all()),
                SelectFilter::make('direction')->options(['credit' => 'Money in', 'debit' => 'Money out']),
                Filter::make('when')->schema([
                    DatePicker::make('from'),
                    DatePicker::make('until'),
                ])->query(fn (Builder $query, array $data): Builder => $query
                    ->when($data['from'] ?? null, fn (Builder $q, $date) => $q->whereDate('created_at', '>=', $date))
                    ->when($data['until'] ?? null, fn (Builder $q, $date) => $q->whereDate('created_at', '<=', $date))),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (Transaction $tx): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('tx_ref')->label('Reference')->state($tx->tx_ref)->copyable(),
                            TextEntry::make('when')->state($tx->created_at?->toDayDateTimeString()),
                            TextEntry::make('net')->label('Net amount')->state(number_format((float) $tx->net_amount, 2).' '.$tx->currency),
                            TextEntry::make('description')->state((string) $tx->description)->placeholder('-'),
                            // The details of a payout (account numbers) are for those who pay them.
                            TextEntry::make('meta')->label('Details')->columnSpanFull()
                                ->visible(AdminAudit::may('money.queues'))
                                ->state(json_encode(CardDataScrubber::scrub(is_array($tx->meta) ? $tx->meta : []), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE))
                                ->fontFamily('mono'),
                        ]),
                    ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListTransactions::route('/'),
        ];
    }
}
