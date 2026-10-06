<?php

namespace App\Filament\Resources\UsdtDepositAddresses;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\UsdtDepositAddresses\Pages\CreateUsdtDepositAddress;
use App\Filament\Resources\UsdtDepositAddresses\Pages\ListUsdtDepositAddresses;
use App\Models\UsdtDepositAddress;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\TextInput;
use Filament\Infolists\Components\TextEntry;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use UnitEnum;

/**
 * On-chain USDT deposit addresses assigned to customers or held in the company reserve pool.
 */
class UsdtDepositAddressResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = UsdtDepositAddress::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedQrCode;

    protected static string|UnitEnum|null $navigationGroup = 'Treasury & Ledger';

    protected static ?string $modelLabel = 'USDT deposit address';

    protected static ?string $slug = 'usdt-deposit-addresses';

    protected static ?int $navigationSort = 3;

    protected static ?string $recordTitleAttribute = 'address';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function canCreate(): bool
    {
        return AdminAudit::may('money.queues');
    }

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.usdt_deposit_addresses');
    }

    public static function form(Schema $schema): Schema
    {
        return $schema->components([
            Section::make('Deposit Address Information')->columns(2)->schema([
                Select::make('user_id')
                    ->label('Customer')
                    ->relationship('user', 'email')
                    ->searchable()
                    ->required()
                    ->helperText('Select the customer this deposit address belongs to.'),
                TextInput::make('address')
                    ->label('USDT Address')
                    ->required()
                    ->maxLength(120)
                    ->unique(ignoreRecord: true)
                    ->helperText('TRC-20 (starts with T) or ERC-20 / BEP-20 (starts with 0x).'),
                Select::make('network')
                    ->label('Network')
                    ->options([
                        'TRC20' => 'TRON (TRC-20)',
                        'ERC20' => 'Ethereum (ERC-20)',
                        'BEP20' => 'BNB Smart Chain (BEP-20)',
                    ])
                    ->default('TRC20')
                    ->required(),
                Select::make('provider')
                    ->label('Provider')
                    ->options([
                        'ziiropay' => 'ZiiroPay',
                        'strowallet' => 'StroWallet',
                        'manual' => 'NyZen Treasury / Cold Storage',
                    ])
                    ->default('ziiropay')
                    ->required(),
                Select::make('mode')
                    ->label('Environment Mode')
                    ->options([
                        'live' => 'Live (Production)',
                        'sandbox' => 'Sandbox (Testnet)',
                    ])
                    ->default('live')
                    ->required(),
            ]),
        ]);
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('created_at')->label('Added')->dateTime()->sortable(),
                TextColumn::make('address')->label('Wallet Address')->searchable()->copyable(),
                TextColumn::make('network')->badge()->color('primary'),
                TextColumn::make('provider')->badge()->color('gray'),
                TextColumn::make('user.name')->label('Customer')
                    ->placeholder('Treasury Pool (Unassigned)')
                    ->url(fn (UsdtDepositAddress $addr): ?string => $addr->user_id ? CustomerResource::getUrl('view', ['record' => $addr->user_id]) : null),
                TextColumn::make('deposits_count')->counts('deposits')->label('Deposits')->badge()->color('success'),
                TextColumn::make('status')->badge()
                    ->state(fn (UsdtDepositAddress $addr): string => $addr->retired_at ? 'Retired' : 'Active')
                    ->color(fn (string $state): string => $state === 'Active' ? 'success' : 'danger'),
                TextColumn::make('last_checked_at')->label('Last Checked')->dateTime()->placeholder('Never'),
            ])
            ->filters([
                SelectFilter::make('network')->options([
                    'TRC20' => 'TRC20',
                    'ERC20' => 'ERC20',
                    'BEP20' => 'BEP20',
                ]),
                SelectFilter::make('provider')->options([
                    'ziiropay' => 'ZiiroPay',
                    'strowallet' => 'StroWallet',
                    'manual' => 'NyZen Treasury',
                ]),
            ])
            ->recordActions([
                Action::make('details')
                    ->label('Details')
                    ->icon(Heroicon::OutlinedEye)
                    ->modalSubmitAction(false)
                    ->modalCancelActionLabel('Close')
                    ->schema(fn (UsdtDepositAddress $addr): array => [
                        Section::make()->columns(2)->schema([
                            TextEntry::make('address')->label('Address')->state($addr->address)->copyable(),
                            TextEntry::make('network')->state($addr->network),
                            TextEntry::make('provider')->state(strtoupper($addr->provider)),
                            TextEntry::make('mode')->state(strtoupper($addr->mode)),
                            TextEntry::make('customer')->label('Assigned Customer')->state($addr->user?->name ?? 'None (Pool)'),
                            TextEntry::make('created')->state($addr->created_at?->toDayDateTimeString()),
                            TextEntry::make('retired')->label('Retirement Date')->state($addr->retired_at?->toDayDateTimeString() ?? 'Currently Active'),
                            TextEntry::make('total_deposits')->label('Deposits Received')->state($addr->deposits()->count().' deposit transaction(s)'),
                        ]),
                    ]),
                Action::make('retire')
                    ->label('Retire')
                    ->icon(Heroicon::OutlinedArchiveBoxArrowDown)
                    ->color('danger')
                    ->visible(fn (UsdtDepositAddress $addr): bool => AdminAudit::may('money.queues') && $addr->retired_at === null)
                    ->requiresConfirmation()
                    ->modalDescription('Retiring this address stops assigning it to new users. Existing deposits can still be matched.')
                    ->action(function (UsdtDepositAddress $addr): void {
                        $addr->update(['retired_at' => now()]);
                        AdminAudit::record('usdt_address.retire', "Retired USDT address {$addr->address}", $addr);
                        Notification::make()->title('Deposit address retired')->success()->send();
                    }),
                Action::make('activate')
                    ->label('Reactivate')
                    ->icon(Heroicon::OutlinedArrowPath)
                    ->color('success')
                    ->visible(fn (UsdtDepositAddress $addr): bool => AdminAudit::may('money.queues') && $addr->retired_at !== null)
                    ->requiresConfirmation()
                    ->action(function (UsdtDepositAddress $addr): void {
                        $addr->update(['retired_at' => null]);
                        AdminAudit::record('usdt_address.activate', "Reactivated USDT address {$addr->address}", $addr);
                        Notification::make()->title('Deposit address reactivated')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListUsdtDepositAddresses::route('/'),
            'create' => CreateUsdtDepositAddress::route('/create'),
        ];
    }
}
