<?php

namespace App\Filament\Resources\UsernameReservations;

use App\Filament\Concerns\ManagedContent;
use App\Filament\Resources\UsernameReservations\Pages\CreateUsernameReservation;
use App\Filament\Resources\UsernameReservations\Pages\EditUsernameReservation;
use App\Filament\Resources\UsernameReservations\Pages\ListUsernameReservations;
use App\Models\UsernameReservation;
use BackedEnum;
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
 * Reserved VIP and system usernames prevented from public customer registration.
 */
class UsernameReservationResource extends Resource
{
    use ManagedContent;

    protected static ?string $model = UsernameReservation::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedAtSymbol;

    protected static string|UnitEnum|null $navigationGroup = 'Customers';

    protected static ?string $modelLabel = 'reserved username';

    protected static ?string $slug = 'reserved-usernames';

    protected static ?int $navigationSort = 9;

    protected static ?string $recordTitleAttribute = 'username';

    protected static function ability(): string
    {
        return 'app.manage';
    }

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.reserved_usernames');
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Reservation details')->columns(2)->schema([
                TextInput::make('username')
                    ->label('Reserved username')
                    ->prefix('@')
                    ->required()
                    ->maxLength(30)
                    ->unique(ignoreRecord: true)
                    ->helperText('Will be saved in lowercase without the @ symbol (e.g. admin, ceo, support, official).'),
                TextInput::make('reason')
                    ->label('Reason / Reservation note')
                    ->required()
                    ->maxLength(255)
                    ->helperText('e.g. Executive handle, brand protection, staff impersonation risk.'),
                Toggle::make('is_active')
                    ->label('Reservation active')
                    ->default(true)
                    ->helperText('When active, registration with this handle is immediately blocked.'),
            ]),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('username')->label('Handle')
                    ->state(fn (UsernameReservation $r): string => '@'.$r->username)
                    ->searchable()
                    ->copyable(),
                TextColumn::make('reason')->label('Reason / Note')->searchable(),
                IconColumn::make('is_active')->label('Active')->boolean(),
                TextColumn::make('created_at')->label('Reserved since')->dateTime()->sortable(),
            ])
            ->filters([
                TernaryFilter::make('is_active')->label('Active')->trueLabel('Blocked')->falseLabel('Released'),
            ])
            ->recordActions([
                EditAction::make(),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListUsernameReservations::route('/'),
            'create' => CreateUsernameReservation::route('/create'),
            'edit' => EditUsernameReservation::route('/{record}/edit'),
        ];
    }
}
