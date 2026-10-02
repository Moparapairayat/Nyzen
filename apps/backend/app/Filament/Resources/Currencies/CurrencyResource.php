<?php

namespace App\Filament\Resources\Currencies;

use App\Filament\Concerns\ManagedContent;
use App\Filament\Resources\Currencies\Pages\CreateCurrency;
use App\Filament\Resources\Currencies\Pages\EditCurrency;
use App\Filament\Resources\Currencies\Pages\ListCurrencies;
use App\Models\Currency;
use App\Services\WalletCurrencyService;
use BackedEnum;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\IconColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Table;
use UnitEnum;

/**
 * Supported fiat currencies and stablecoins: codes, symbols, status, and live rates.
 */
class CurrencyResource extends Resource
{
    use ManagedContent;

    protected static ?string $model = Currency::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedCurrencyDollar;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $navigationLabel = 'Currencies & FX';

    protected static ?string $modelLabel = 'currency';

    protected static ?string $slug = 'currencies';

    protected static ?int $navigationSort = 3;

    protected static function ability(): string
    {
        return 'app.manage';
    }

    protected static function canRemove(): bool
    {
        return false;
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Currency details')->columns(2)->schema([
                TextInput::make('code')
                    ->label('Currency Code (ISO/Token)')
                    ->required()
                    ->maxLength(5)
                    ->extraInputAttributes(['style' => 'text-transform: uppercase'])
                    ->disabled(fn (?Currency $record): bool => $record !== null)
                    ->helperText('3-4 letters (e.g. USD, USDT, BDT, EUR, GBP, CAD).'),
                TextInput::make('name')
                    ->label('Display Name')
                    ->required()
                    ->maxLength(80),
                TextInput::make('symbol')
                    ->label('Currency Symbol')
                    ->required()
                    ->maxLength(8)
                    ->helperText('e.g. $, ৳, €, £, USDT'),
                TextInput::make('exponent')
                    ->label('Decimal places')
                    ->numeric()
                    ->default(2)
                    ->required()
                    ->minValue(0)
                    ->maxValue(8),
                TextInput::make('sort_order')
                    ->label('Sort order')
                    ->numeric()
                    ->default(0)
                    ->helperText('Lower numbers appear first in the app.'),
                Toggle::make('is_active')
                    ->label('Active on platform')
                    ->default(true)
                    ->helperText('When off, users cannot convert or transact in this currency.'),
                Toggle::make('wallet_enabled')
                    ->label('Wallet balances enabled')
                    ->default(true)
                    ->helperText('Whether customers can hold an independent wallet balance in this currency.'),
            ]),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('sort_order')
            ->columns([
                TextColumn::make('code')->label('Code')->badge()->color('primary'),
                TextColumn::make('name')->label('Name')->searchable(),
                TextColumn::make('symbol')->label('Symbol'),
                TextColumn::make('rate_to_usd')
                    ->label('Current Mid-Rate')
                    ->state(function (Currency $record): string {
                        if ($record->code === 'USD') {
                            return '1.0000 USD (Base)';
                        }
                        $rate = app(WalletCurrencyService::class)->rate('USD', $record->code);

                        return number_format($rate, 4).' '.$record->code.' / USD';
                    }),
                IconColumn::make('wallet_enabled')->label('Wallet Enabled')->boolean(),
                IconColumn::make('is_active')->label('Active')->boolean(),
                TextColumn::make('sort_order')->label('Order')->sortable(),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListCurrencies::route('/'),
            'create' => CreateCurrency::route('/create'),
            'edit' => EditCurrency::route('/{record}/edit'),
        ];
    }
}
