<?php

namespace App\Filament\Resources\Waitlist;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Waitlist\Pages\ListWaitlist;
use App\Models\WaitlistEntry;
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

/** Pre-launch and early access waitlist members, referral queues, and founding users. */
class WaitlistResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = WaitlistEntry::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedSparkles;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $navigationLabel = 'Waitlist & access';

    protected static ?string $modelLabel = 'waitlist entry';

    protected static ?string $slug = 'waitlist';

    protected static ?int $navigationSort = 6;

    protected static ?string $recordTitleAttribute = 'email';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'asc')
            ->columns([
                TextColumn::make('id')->label('# Joined')->sortable(),
                TextColumn::make('created_at')->label('Joined When')->dateTime()->sortable(),
                TextColumn::make('name')->label('Name')->searchable()->placeholder('—'),
                TextColumn::make('email')->label('Email Address')->searchable()->copyable(),
                TextColumn::make('referral_code')->label('Referral Code')->copyable()->fontFamily('mono'),
                TextColumn::make('referrals_count')->label('Referrals')->badge()->color('success'),
                TextColumn::make('position')->label('Live Position')
                    ->state(fn (WaitlistEntry $w): string => '#'.$w->position())
                    ->badge()->color('primary'),
                TextColumn::make('founding')->label('Tier')
                    ->state(fn (WaitlistEntry $w): string => $w->id <= WaitlistEntry::FOUNDING_SPOTS ? 'Founding Member' : 'Standard')
                    ->badge()
                    ->color(fn (string $state): string => $state === 'Founding Member' ? 'warning' : 'gray'),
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
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (WaitlistEntry $w): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('email')->label('Email')->state($w->email)->copyable(),
                            TextEntry::make('name')->state($w->name ?? '—'),
                            TextEntry::make('referral_code')->label('Referral Code')->state($w->referral_code)->fontFamily('mono'),
                            TextEntry::make('referred_by')->label('Referred By Code')->state($w->referred_by ?? 'Direct / Organic'),
                            TextEntry::make('referrals_count')->label('Successful Referrals')->state((string) $w->referrals_count),
                            TextEntry::make('position')->label('Current Line Position')->state('#'.$w->position()),
                            TextEntry::make('source')->label('Marketing Source')->state($w->source ?? 'landing'),
                            TextEntry::make('created_at')->label('Joined Date')->state($w->created_at?->toDayDateTimeString()),
                        ]),
                    ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListWaitlist::route('/'),
        ];
    }
}

