<?php

namespace App\Filament\Resources\FxQuotes;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\FxQuotes\Pages\ListFxQuotes;
use App\Models\FxQuote;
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

/** Live currency swaps, converted quotes, and NyZen FX spread margin earnings. */
class FxQuoteResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = FxQuote::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCurrencyDollar;

    protected static string|UnitEnum|null $navigationGroup = 'Treasury & Ledger';

    protected static ?string $navigationLabel = 'Currency swaps';

    protected static ?string $modelLabel = 'currency swap';

    protected static ?string $slug = 'fx-conversions';

    protected static ?int $navigationSort = 3;

    protected static ?string $recordTitleAttribute = 'uuid';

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
                TextColumn::make('user.name')->label('Customer')
                    ->url(fn (FxQuote $quote): ?string => $quote->user_id ? CustomerResource::getUrl('view', ['record' => $quote->user_id]) : null),
                TextColumn::make('pair')->label('Swap Pair')
                    ->state(fn (FxQuote $quote): string => "{$quote->from_currency} → {$quote->to_currency}")
                    ->badge()->color('info'),
                TextColumn::make('sell_minor')->label('Sold')
                    ->state(fn (FxQuote $quote): string => number_format($quote->sell_minor / 100, 2).' '.$quote->from_currency),
                TextColumn::make('buy_minor')->label('Bought')
                    ->state(fn (FxQuote $quote): string => number_format($quote->buy_minor / 100, 2).' '.$quote->to_currency)
                    ->color('success'),
                TextColumn::make('customer_rate')->label('Exchange Rate')
                    ->state(fn (FxQuote $quote): string => number_format((float) $quote->customer_rate, 4)),
                TextColumn::make('spread_minor')->label('NyZen Margin')
                    ->state(fn (FxQuote $quote): string => number_format($quote->spread_minor / 100, 2).' '.$quote->to_currency)
                    ->color('warning'),
                TextColumn::make('status')->badge()
                    ->color(fn (string $state): string => match ($state) {
                        FxQuote::STATUS_CONVERTED => 'success',
                        FxQuote::STATUS_OPEN => 'warning',
                        default => 'gray',
                    }),
            ])
            ->filters([
                SelectFilter::make('status')->options([
                    FxQuote::STATUS_CONVERTED => 'Converted / Swapped',
                    FxQuote::STATUS_OPEN => 'Open Quote',
                ]),
                Filter::make('created_at')->schema([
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
                    ->schema(fn (FxQuote $quote): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('uuid')->label('Quote ID')->state($quote->uuid)->fontFamily('mono'),
                            TextEntry::make('created_at')->state($quote->created_at?->toDayDateTimeString()),
                            TextEntry::make('pair')->label('Pair')->state("{$quote->from_currency} → {$quote->to_currency}"),
                            TextEntry::make('customer_rate')->label('Customer Rate')->state(number_format((float) $quote->customer_rate, 4)),
                            TextEntry::make('mid_rate')->label('Mid-market Rate')->state(number_format((float) $quote->mid_rate, 4)),
                            TextEntry::make('spread_pct')->label('Spread %')->state($quote->spread_percent.'%'),
                            TextEntry::make('spread_booked')->label('Spread Profit Booked')->state(number_format($quote->spread_minor / 100, 2).' '.$quote->to_currency),
                            TextEntry::make('status')->label('Status')->state(strtoupper($quote->status)),
                            TextEntry::make('converted_at')->label('Converted At')->state($quote->converted_at?->toDayDateTimeString() ?? 'Not converted'),
                        ]),
                    ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListFxQuotes::route('/'),
        ];
    }
}

