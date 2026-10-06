<?php

namespace App\Filament\Resources\Coupons;

use App\Filament\Concerns\ManagedContent;
use App\Filament\Resources\Coupons\Pages\CreateCoupon;
use App\Filament\Resources\Coupons\Pages\EditCoupon;
use App\Filament\Resources\Coupons\Pages\ListCoupons;
use App\Models\BenefitCoupon;
use BackedEnum;
use Filament\Actions\EditAction;
use Filament\Forms\Components\ColorPicker;
use Filament\Forms\Components\DateTimePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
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
 * Coupons in the app's Benefits. A discount is money, so only the owner sets them; a coupon is
 * never removed (people may have used it), only turned off or ended.
 */
class CouponResource extends Resource
{
    use ManagedContent;

    protected static ?string $model = BenefitCoupon::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedTicket;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $navigationLabel = 'Coupons & rewards';

    protected static ?string $modelLabel = 'coupon';

    protected static ?string $slug = 'coupons';

    protected static ?int $navigationSort = 5;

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
            Section::make('What people see')->columns(2)->schema([
                TextInput::make('title')->required()->maxLength(120),
                TextInput::make('coupon_code')->label('Code')->required()->maxLength(40)->unique(ignoreRecord: true)
                    ->dehydrateStateUsing(fn (?string $state): string => strtoupper(trim((string) $state))),
                TextInput::make('badge')->maxLength(40)->placeholder('10% Off'),
                TextInput::make('category')->maxLength(60)->placeholder('Payments'),
                TextInput::make('partner_name')->label('Partner')->maxLength(120),
                TextInput::make('channel')->maxLength(60)->placeholder('Wallet payment'),
                ColorPicker::make('color')->default('#007A6C'),
                Toggle::make('is_featured')->label('Featured'),
                Textarea::make('description')->rows(3)->columnSpanFull(),
                Textarea::make('terms')->rows(3)->columnSpanFull(),
            ]),
            Section::make('The discount')->columns(3)->schema([
                Select::make('discount_type')->options(['percent' => 'Percent', 'fixed' => 'Fixed amount'])->required()->default('percent'),
                TextInput::make('discount_value')->label('Discount')->numeric()->required()->minValue(0.01)
                    ->rule(fn ($get) => $get('discount_type') === 'percent' ? 'max:90' : 'max:100000'),
                TextInput::make('max_discount')->label('At most')->numeric()->minValue(0),
                TextInput::make('min_amount')->label('Least payment')->numeric()->minValue(0)->default(0)->required(),
                TextInput::make('usage_limit')->label('Uses in all')->numeric()->minValue(1),
                TextInput::make('usage_limit_per_user')->label('Uses per person')->numeric()->minValue(1),
                DateTimePicker::make('starts_at')->label('From'),
                DateTimePicker::make('ends_at')->label('Until')->after('starts_at'),
                Toggle::make('is_active')->label('On')->default(true),
            ]),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('sort_order')
            ->columns([
                TextColumn::make('coupon_code')->label('Code')->badge()->searchable(),
                TextColumn::make('title')->searchable(),
                TextColumn::make('discount')->state(fn (BenefitCoupon $coupon): string => $coupon->discount_type === 'percent'
                    ? rtrim(rtrim(number_format((float) $coupon->discount_value, 2), '0'), '.').'%'
                    : number_format((float) $coupon->discount_value, 2)),
                TextColumn::make('usage_count')->label('Used')->numeric(),
                TextColumn::make('ends_at')->label('Until')->dateTime()->placeholder('No end'),
                IconColumn::make('is_active')->label('On')->boolean(),
            ])
            ->recordActions([EditAction::make()]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListCoupons::route('/'),
            'create' => CreateCoupon::route('/create'),
            'edit' => EditCoupon::route('/{record}/edit'),
        ];
    }
}
