<?php

namespace App\Filament\Resources\PhysicalCardWaitlist;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\PhysicalCardWaitlist\Pages\ListPhysicalCardWaitlist;
use App\Models\PhysicalCardWaitlistEntry;
use BackedEnum;
use Filament\Resources\Resource;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/** Customers waiting for the physical card, in the order they joined, with where it goes. */
class PhysicalCardWaitlistResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = PhysicalCardWaitlistEntry::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCreditCard;

    protected static string|UnitEnum|null $navigationGroup = 'Customers';

    protected static ?string $navigationLabel = 'Physical card waitlist';

    protected static ?string $modelLabel = 'physical card waitlist entry';

    protected static ?string $slug = 'physical-card-waitlist';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'asc')
            ->columns([
                TextColumn::make('position')->label('#')
                    ->state(fn (PhysicalCardWaitlistEntry $entry): string => '#'.$entry->position())
                    ->badge()->color('primary'),
                TextColumn::make('user.name')->label('Customer')->searchable()->placeholder('—'),
                TextColumn::make('user.email')->label('Email')->searchable()->copyable(),
                TextColumn::make('city')->label('City')->searchable()->placeholder('—'),
                TextColumn::make('country_code')->label('Country')->badge()->placeholder('—'),
                TextColumn::make('created_at')->label('Joined')->dateTime()->sortable(),
            ])
            ->filters([
                SelectFilter::make('country_code')->label('Country')
                    ->options(fn (): array => PhysicalCardWaitlistEntry::query()
                        ->whereNotNull('country_code')
                        ->distinct()
                        ->orderBy('country_code')
                        ->pluck('country_code', 'country_code')
                        ->all()),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListPhysicalCardWaitlist::route('/'),
        ];
    }
}
