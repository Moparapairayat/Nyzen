<?php

namespace App\Filament\Resources\JournalEntries;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\JournalEntries\Pages\ListJournalEntries;
use App\Models\JournalEntry;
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

/** Immutable double-entry journal movements balancing debits and credits across the ledger. */
class JournalEntryResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = JournalEntry::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedDocumentDuplicate;

    protected static string|UnitEnum|null $navigationGroup = 'Treasury & Ledger';

    protected static ?string $navigationLabel = 'Journal entries';

    protected static ?string $modelLabel = 'journal entry';

    protected static ?string $slug = 'journal-entries';

    protected static ?int $navigationSort = 2;

    protected static ?string $recordTitleAttribute = 'reference';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('posted_at')->label('Posted')->dateTime()->sortable(),
                TextColumn::make('reference')->label('Reference')->searchable()->copyable()->fontFamily('mono'),
                TextColumn::make('type')->label('Type')->badge()->color('gray'),
                TextColumn::make('description')->label('Description')->limit(40)->placeholder('—'),
                TextColumn::make('user.name')->label('Customer')
                    ->placeholder('System')
                    ->url(fn (JournalEntry $entry): ?string => $entry->user_id ? CustomerResource::getUrl('view', ['record' => $entry->user_id]) : null),
                TextColumn::make('postings_count')->counts('postings')->label('Legs / Postings')->badge()->color('info'),
            ])
            ->filters([
                SelectFilter::make('type')->options(fn (): array => JournalEntry::query()->distinct()->pluck('type', 'type')->all()),
                Filter::make('posted_at')->schema([
                    DatePicker::make('from'),
                    DatePicker::make('until'),
                ])->query(fn (Builder $query, array $data): Builder => $query
                    ->when($data['from'] ?? null, fn (Builder $q, $date) => $q->whereDate('posted_at', '>=', $date))
                    ->when($data['until'] ?? null, fn (Builder $q, $date) => $q->whereDate('posted_at', '<=', $date))),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Inspect Legs')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (JournalEntry $entry): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('reference')->label('Reference')->state($entry->reference)->fontFamily('mono'),
                            TextEntry::make('posted_at')->state($entry->posted_at?->toDayDateTimeString()),
                            TextEntry::make('type')->state(strtoupper($entry->type)),
                            TextEntry::make('description')->state($entry->description ?? '—'),
                            TextEntry::make('postings')->label('Postings Breakdown')->columnSpanFull()
                                ->state(function () use ($entry): string {
                                    $legs = $entry->postings()->with('account')->get();

                                    return $legs->map(fn ($p) => sprintf(
                                        '[%s] %s %s: %s (Account: %s)',
                                        strtoupper($p->direction),
                                        number_format($p->amount_minor / 100, 2),
                                        $p->currency,
                                        $p->account?->purpose ?? 'unknown',
                                        $p->account?->code ?? '—',
                                    ))->implode("\n");
                                })
                                ->fontFamily('mono'),
                        ]),
                    ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListJournalEntries::route('/'),
        ];
    }
}
