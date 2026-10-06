<?php

namespace App\Filament\Resources\Countries;

use App\Filament\Concerns\ManagedContent;
use App\Filament\Resources\Countries\Pages\CreateCountry;
use App\Filament\Resources\Countries\Pages\EditCountry;
use App\Filament\Resources\Countries\Pages\ListCountries;
use App\Models\Country;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Actions\EditAction;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\IconColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\TernaryFilter;
use Filament\Tables\Table;
use UnitEnum;

/**
 * The countries the app offers at sign-up and when sending money: which dial code belongs to
 * which country, how many digits a mobile number has there, and whether the team still offers
 * the country at all. The app reads this list from the API, so a change here reaches phones
 * on their next start without a new build.
 */
class CountryResource extends Resource
{
    use ManagedContent;

    protected static ?string $model = Country::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedGlobeAlt;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $modelLabel = 'country';

    protected static ?string $slug = 'countries';

    protected static ?int $navigationSort = 7;

    protected static function ability(): string
    {
        return 'app.manage';
    }

    /** Customers are registered against a country, so a row is hidden, never removed. */
    protected static function canRemove(): bool
    {
        return false;
    }

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.countries');
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Country details')->columns(2)->schema([
                TextInput::make('code')
                    ->label('ISO Code')
                    ->required()
                    ->maxLength(2)
                    ->extraInputAttributes(['style' => 'text-transform: uppercase'])
                    ->disabled(fn (?Country $record): bool => $record !== null)
                    ->rules(['regex:/^[A-Za-z]{2}$/'])
                    ->helperText('Two letters, e.g. BD, GB, US. It cannot be changed later.'),
                TextInput::make('dial_code')
                    ->label('Dial Code')
                    ->required()
                    ->maxLength(12)
                    ->helperText('With the plus sign, e.g. +880.'),
                TextInput::make('name')
                    ->label('Display Name')
                    ->required()
                    ->maxLength(120),
                TextInput::make('mobile_number_digit')
                    ->label('Mobile number digits')
                    ->numeric()
                    ->minValue(4)
                    ->maxValue(15)
                    ->helperText('How many digits a number has after the dial code. BD uses 10.'),
                TextInput::make('sort_order')
                    ->label('Sort order')
                    ->numeric()
                    ->default(0)
                    ->helperText('Lower numbers appear first in the app.'),
                Toggle::make('is_active')
                    ->label('Offered in the app')
                    ->default(true)
                    ->helperText('When off, the country disappears from sign-up and send money.'),
            ]),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('sort_order')
            ->reorderable('sort_order')
            ->columns([
                TextColumn::make('code')
                    ->label('Code')
                    ->badge()
                    ->color('primary')
                    ->searchable(),
                TextColumn::make('name')->label('Name')->searchable()->sortable(),
                TextColumn::make('dial_code')->label('Dial Code')->searchable(),
                TextColumn::make('mobile_number_digit')
                    ->label('Digits')
                    ->placeholder('—')
                    ->alignEnd(),
                IconColumn::make('is_active')->label('Offered')->boolean(),
            ])
            ->filters([
                TernaryFilter::make('is_active')->label('Offered')->default(true),
            ])
            ->recordActions([
                EditAction::make(),
                Action::make('toggleOffered')
                    ->label(fn (Country $record): string => $record->is_active ? 'Stop offering' : 'Offer again')
                    ->icon(fn (Country $record): Heroicon => $record->is_active ? Heroicon::OutlinedNoSymbol : Heroicon::OutlinedCheckCircle)
                    ->color(fn (Country $record): string => $record->is_active ? 'danger' : 'success')
                    ->requiresConfirmation()
                    ->action(function (Country $record): void {
                        $nowActive = ! $record->is_active;
                        $record->update(['is_active' => $nowActive]);

                        AdminAudit::record(
                            $nowActive ? 'country.offer' : 'country.withdraw',
                            ($nowActive ? 'Started offering ' : 'Stopped offering ').$record->name.' ('.$record->dial_code.')',
                            $record,
                        );
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListCountries::route('/'),
            'create' => CreateCountry::route('/create'),
            'edit' => EditCountry::route('/{record}/edit'),
        ];
    }
}
