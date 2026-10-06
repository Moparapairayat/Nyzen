<?php

namespace App\Filament\Resources\ServiceCatalogs;

use App\Filament\Concerns\ManagedContent;
use App\Filament\Resources\ServiceCatalogs\Pages\CreateServiceCatalog;
use App\Filament\Resources\ServiceCatalogs\Pages\EditServiceCatalog;
use App\Filament\Resources\ServiceCatalogs\Pages\ListServiceCatalogs;
use App\Models\ServiceCatalogItem;
use BackedEnum;
use Filament\Actions\EditAction;
use Filament\Forms\Components\KeyValue;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\IconColumn;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Filters\TernaryFilter;
use Filament\Tables\Table;
use UnitEnum;

/**
 * Service catalog items: supported banks, MFS providers, educational institutions,
 * airtime operators, and rewards campaigns. Shown directly inside the user app.
 */
class ServiceCatalogResource extends Resource
{
    use ManagedContent;

    protected static ?string $model = ServiceCatalogItem::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedBuildingOffice2;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $modelLabel = 'service item';

    protected static ?string $slug = 'service-catalog';

    protected static ?int $navigationSort = 8;

    protected static ?string $recordTitleAttribute = 'title';

    protected static function ability(): string
    {
        return 'app.manage';
    }

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.service_catalog');
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Service item details')->columns(2)->schema([
                Select::make('module')
                    ->label('Module')
                    ->options([
                        'banking' => 'Bank transfer',
                        'mfs' => 'Mobile wallet (MFS)',
                        'education' => 'Education fee',
                        'airtime' => 'Airtime',
                        'rewards' => 'Coupons & rewards',
                    ])
                    ->required(),
                TextInput::make('category')
                    ->label('Category')
                    ->required()
                    ->maxLength(60)
                    ->helperText('e.g. bank, provider, institution, operator, country, partner, redeem_option'),
                TextInput::make('code')
                    ->label('Unique code')
                    ->required()
                    ->maxLength(120)
                    ->helperText('Identifier used by system APIs (e.g. DBBL, bkash, du, BD-OP1).'),
                TextInput::make('title')
                    ->label('Title / Name')
                    ->required()
                    ->maxLength(180),
                TextInput::make('subtitle')
                    ->label('Subtitle / Description')
                    ->maxLength(220),
                TextInput::make('sort_order')
                    ->label('Sort order')
                    ->numeric()
                    ->default(0)
                    ->helperText('Lower numbers appear higher in the app lists.'),
                Toggle::make('is_active')
                    ->label('Active in app')
                    ->default(true)
                    ->helperText('When turned off, this service item is hidden from the mobile catalog.'),
                KeyValue::make('meta')
                    ->label('Extra configuration (JSON / Meta)')
                    ->columnSpanFull()
                    ->helperText('Optional parameters such as logo, routing code, account formats, or min/max limits.'),
            ]),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('sort_order', 'asc')
            ->columns([
                TextColumn::make('module')->badge()
                    ->color(fn (string $state): string => match ($state) {
                        'banking' => 'primary',
                        'mfs' => 'success',
                        'education' => 'info',
                        'airtime' => 'warning',
                        'rewards' => 'gray',
                        default => 'gray',
                    }),
                TextColumn::make('category')->badge()->color('gray'),
                TextColumn::make('code')->searchable()->copyable(),
                TextColumn::make('title')->searchable()->description(fn (ServiceCatalogItem $item): ?string => $item->subtitle),
                IconColumn::make('is_active')->label('Active')->boolean(),
                TextColumn::make('sort_order')->label('Order')->sortable(),
            ])
            ->filters([
                SelectFilter::make('module')->options([
                    'banking' => 'Bank transfer',
                    'mfs' => 'Mobile wallet (MFS)',
                    'education' => 'Education fee',
                    'airtime' => 'Airtime',
                    'rewards' => 'Rewards',
                ]),
                TernaryFilter::make('is_active')->label('Status')->trueLabel('Active')->falseLabel('Hidden'),
            ])
            ->recordActions([
                EditAction::make(),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListServiceCatalogs::route('/'),
            'create' => CreateServiceCatalog::route('/create'),
            'edit' => EditServiceCatalog::route('/{record}/edit'),
        ];
    }
}
