<?php

namespace App\Filament\Resources\Wallets;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\CustomerResource;
use App\Filament\Resources\Wallets\Pages\ListWallets;
use App\Models\User;
use App\Models\Wallet;
use App\Services\WalletFlowService;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Resources\Resource;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\Filter;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Database\Eloquent\Builder;
use UnitEnum;

/**
 * Multi-currency customer wallets holding balances across USD, BDT, EUR, GBP, and USDT.
 */
class WalletResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = Wallet::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedWallet;

    protected static string|UnitEnum|null $navigationGroup = 'Treasury & Ledger';

    protected static ?string $modelLabel = 'customer wallet';

    protected static ?string $slug = 'wallets';

    protected static ?int $navigationSort = 4;

    protected static ?string $recordTitleAttribute = 'currency';

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function getNavigationLabel(): string
    {
        return __('admin.modules.wallets');
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('balance', 'desc')
            ->columns([
                TextColumn::make('user.name')->label('Customer')->searchable()
                    ->description(fn (Wallet $w): string => $w->user?->email ?? '—')
                    ->url(fn (Wallet $w): ?string => $w->user_id ? CustomerResource::getUrl('view', ['record' => $w->user_id]) : null),
                TextColumn::make('currency')->badge()->color(fn (string $state): string => match ($state) {
                    'USD' => 'primary',
                    'USDT' => 'success',
                    'BDT' => 'warning',
                    'EUR' => 'info',
                    'GBP' => 'secondary',
                    default => 'gray',
                }),
                TextColumn::make('balance')->label('Available balance')
                    ->state(fn (Wallet $w): string => number_format((float) $w->balance, 2).' '.$w->currency)
                    ->color(fn (Wallet $w): string => (float) $w->balance > 0 ? 'success' : 'gray')
                    ->sortable(),
                TextColumn::make('status')->badge()
                    ->color(fn (?string $state): string => match ($state) {
                        'active' => 'success',
                        'frozen', 'locked' => 'danger',
                        default => 'warning',
                    }),
                TextColumn::make('updated_at')->label('Last updated')->dateTime()->sortable(),
            ])
            ->filters([
                SelectFilter::make('currency')->options(fn (): array => Wallet::query()->distinct()->orderBy('currency')->pluck('currency', 'currency')->all()),
                SelectFilter::make('status')->options([
                    'active' => 'Active',
                    'frozen' => 'Frozen / Locked',
                ]),
                Filter::make('has_balance')
                    ->label('Funded wallets only (> 0)')
                    ->query(fn (Builder $query): Builder => $query->where('balance', '>', 0)),
            ])
            ->recordActions([
                Action::make('adjustBalance')
                    ->label('Adjust')
                    ->icon(Heroicon::OutlinedBanknotes)
                    ->color('warning')
                    ->visible(fn (): bool => AdminAudit::may('customers.manage'))
                    ->modalHeading(fn (Wallet $wallet): string => "Adjust {$wallet->currency} balance for {$wallet->user?->name}")
                    ->modalDescription('Record a double-entry financial adjustment directly to this wallet with an immutable audit trail.')
                    ->schema([
                        Select::make('direction')
                            ->label('Adjustment type')
                            ->options([
                                'credit' => 'Credit (Add funds to customer wallet)',
                                'debit' => 'Debit (Deduct funds from customer wallet)',
                            ])
                            ->default('credit')
                            ->required(),
                        TextInput::make('amount')
                            ->label('Amount')
                            ->numeric()
                            ->required()
                            ->minValue(0.01)
                            ->step(0.01),
                        Textarea::make('reason')
                            ->label('Reason / Audit note')
                            ->placeholder('e.g. Deposit reconciliation, manual refund, or correction.')
                            ->required()
                            ->minLength(5)
                            ->maxLength(255),
                    ])
                    ->action(function (Wallet $wallet, array $data): void {
                        $direction = (string) $data['direction'];
                        $amount = round((float) $data['amount'], 2);
                        $reason = trim((string) $data['reason']);
                        $currency = (string) $wallet->currency;
                        $user = $wallet->user;

                        if (! $user instanceof User) {
                            return;
                        }

                        if ($direction === 'debit' && (float) $wallet->balance < $amount) {
                            Notification::make()
                                ->title('Insufficient balance')
                                ->body(sprintf('Wallet balance is %.2f %s, less than requested deduction of %.2f %s.', (float) $wallet->balance, $currency, $amount, $currency))
                                ->danger()
                                ->send();

                            return;
                        }

                        $walletFlow = app(WalletFlowService::class);
                        $admin = AdminAudit::admin();
                        $idempotencyKey = 'admin_adj:'.$user->id.':'.bin2hex(random_bytes(8));
                        $description = 'Admin balance adjustment: '.$reason;

                        $tx = $walletFlow->record(
                            user: $user,
                            wallet: $wallet,
                            type: 'adjustment',
                            direction: $direction,
                            amount: $amount,
                            fee: 0.00,
                            walletDelta: $direction === 'credit' ? $amount : -$amount,
                            description: $description,
                            meta: [
                                'admin_id' => $admin?->id,
                                'admin_name' => $admin?->name,
                                'admin_email' => $admin?->email,
                                'reason' => $reason,
                                'source' => 'filament_wallets_panel',
                            ],
                            status: 'success',
                            idempotencyKey: $idempotencyKey,
                        );

                        AdminAudit::record(
                            'wallet.balance_adjustment',
                            sprintf('%s %.2f %s for %s (%s) — Ref: %s', ucfirst($direction), $amount, $currency, $user->name, $user->email, $tx->tx_ref),
                            $wallet,
                            [
                                'direction' => $direction,
                                'amount' => $amount,
                                'currency' => $currency,
                                'reason' => $reason,
                                'tx_ref' => $tx->tx_ref,
                            ],
                        );

                        Notification::make()
                            ->title(sprintf('Wallet successfully %sed', $direction))
                            ->body(sprintf('Processed %.2f %s for %s. New balance: %.2f %s', $amount, $currency, $user->name, (float) $wallet->fresh()->balance, $currency))
                            ->success()
                            ->send();
                    }),
                Action::make('freeze')
                    ->label('Freeze')
                    ->icon(Heroicon::OutlinedLockClosed)
                    ->color('danger')
                    ->visible(fn (Wallet $w): bool => AdminAudit::may('customers.manage') && $w->status !== 'frozen')
                    ->requiresConfirmation()
                    ->modalDescription('Freezing this wallet prevents the customer from spending or withdrawing from this currency.')
                    ->action(function (Wallet $w): void {
                        $w->update(['status' => 'frozen']);
                        AdminAudit::record('wallet.freeze', "Frozen {$w->currency} wallet for customer #{$w->user_id}", $w);
                        Notification::make()->title('Wallet frozen')->success()->send();
                    }),
                Action::make('unfreeze')
                    ->label('Unfreeze')
                    ->icon(Heroicon::OutlinedLockOpen)
                    ->color('success')
                    ->visible(fn (Wallet $w): bool => AdminAudit::may('customers.manage') && $w->status === 'frozen')
                    ->requiresConfirmation()
                    ->action(function (Wallet $w): void {
                        $w->update(['status' => 'active']);
                        AdminAudit::record('wallet.unfreeze', "Unfrozen {$w->currency} wallet for customer #{$w->user_id}", $w);
                        Notification::make()->title('Wallet unfrozen')->success()->send();
                    }),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListWallets::route('/'),
        ];
    }
}
