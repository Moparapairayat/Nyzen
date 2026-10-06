<?php

namespace App\Filament\Resources\Customers\Pages;

use App\Filament\Resources\Customers\CustomerResource;
use App\Models\User;
use App\Models\Wallet;
use App\Services\WalletCurrencyService;
use App\Services\WalletFlowService;
use App\Support\AdminAudit;
use App\Support\TransactionPin;
use Filament\Actions\Action;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\ViewRecord;
use Filament\Support\Icons\Heroicon;

/**
 * One customer in full. Owner and operations can suspend or reactivate the account and lift a
 * PIN lock; support and compliance only look. Opening a customer is itself written down.
 */
class ViewCustomer extends ViewRecord
{
    protected static string $resource = CustomerResource::class;

    public function mount(int|string $record): void
    {
        parent::mount($record);
        AdminAudit::record('customer.view', 'Opened customer #'.$this->getRecord()->getKey(), $this->getRecord());
    }

    public function getSubheading(): ?string
    {
        /** @var User $user */
        $user = $this->customer();
        $parts = array_filter([
            $user->username ? '@'.$user->username : null,
            $user->wallet_id ? 'Wallet: '.$user->wallet_id : null,
            'Customer #'.$user->id,
            'Member since '.optional($user->created_at)->format('M d, Y'),
        ]);

        return implode('  •  ', $parts);
    }

    protected function getHeaderActions(): array
    {
        $canManage = fn (): bool => AdminAudit::may('customers.manage');

        return [
            Action::make('suspend')
                ->label('Suspend account')
                ->icon(Heroicon::OutlinedNoSymbol)
                ->color('danger')
                ->visible(fn (): bool => $canManage() && $this->customer()->account_status === 'active')
                ->modalDescription('They are signed out everywhere and can’t sign in or move money until reactivated. Their money stays where it is.')
                ->schema([
                    Textarea::make('reason')->label('Why (kept with the account)')->required()->maxLength(255),
                ])
                ->action(function (array $data): void {
                    $user = $this->customer();
                    $user->forceFill(['account_status' => 'suspended', 'account_closure_reason' => (string) $data['reason']])->save();
                    $user->tokens()->delete();
                    AdminAudit::record('customer.suspend', 'Suspended customer #'.$user->id, $user, ['reason' => $data['reason']]);
                    Notification::make()->title('Account suspended')->success()->send();
                }),
            Action::make('reactivate')
                ->label('Reactivate account')
                ->icon(Heroicon::OutlinedCheckCircle)
                ->color('success')
                ->visible(fn (): bool => $canManage() && $this->customer()->account_status === 'suspended')
                ->requiresConfirmation()
                ->action(function (): void {
                    $user = $this->customer();
                    $user->forceFill(['account_status' => 'active', 'account_closure_reason' => null])->save();
                    AdminAudit::record('customer.reactivate', 'Reactivated customer #'.$user->id, $user);
                    Notification::make()->title('Account active again')->success()->send();
                }),
            Action::make('adjustBalance')
                ->label('Adjust balance')
                ->icon(Heroicon::OutlinedBanknotes)
                ->color('warning')
                ->visible($canManage)
                ->modalHeading('Manual balance adjustment')
                ->modalDescription('Record a double-entry financial adjustment directly to the customer wallet with an immutable audit log trail.')
                ->schema([
                    Select::make('currency')
                        ->label('Wallet currency')
                        ->options(function (): array {
                            $user = $this->customer();
                            $wallets = $user->wallets()->get()->keyBy(fn (Wallet $w): string => strtoupper((string) $w->currency));
                            $supported = app(WalletCurrencyService::class)->supportedWalletCodes();
                            $options = [];
                            foreach ($supported as $code) {
                                $balance = (float) ($wallets->get($code)?->balance ?? 0);
                                $options[$code] = "{$code} Wallet — Current: ".number_format($balance, 2)." {$code}";
                            }

                            return $options;
                        })
                        ->required()
                        ->default('USD'),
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
                        ->placeholder('e.g. Refund for failed payment reference #12345, or operational balance correction.')
                        ->required()
                        ->minLength(5)
                        ->maxLength(255),
                ])
                ->action(function (array $data): void {
                    $user = $this->customer();
                    $currency = strtoupper((string) $data['currency']);
                    $direction = (string) $data['direction'];
                    $amount = round((float) $data['amount'], 2);
                    $reason = trim((string) $data['reason']);

                    $walletFlow = app(WalletFlowService::class);
                    $wallet = $walletFlow->walletFor($user, $currency);

                    if ($direction === 'debit' && (float) $wallet->balance < $amount) {
                        Notification::make()
                            ->title('Adjustment failed: Insufficient balance')
                            ->body(sprintf('Customer has %.2f %s, which is less than the requested deduction of %.2f %s.', (float) $wallet->balance, $currency, $amount, $currency))
                            ->danger()
                            ->send();

                        return;
                    }

                    $admin = AdminAudit::admin();
                    $idempotencyKey = 'admin_adj:'.$user->id.':'.bin2hex(random_bytes(8));
                    $description = 'Admin balance adjustment: '.$reason;

                    try {
                        $delta = $direction === 'debit' ? -abs($amount) : abs($amount);

                        $tx = $walletFlow->record(
                            $user,
                            $wallet,
                            'adjustment',
                            $direction,
                            $amount,
                            0.0,
                            $delta,
                            $description,
                            [
                                'admin_id' => $admin?->id,
                                'admin_email' => $admin?->email,
                                'reason' => $reason,
                                'counterparty' => ['type' => 'SYSTEM', 'name' => 'Platform Adjustment'],
                            ],
                            idempotencyKey: $idempotencyKey,
                        );
                    } catch (\Throwable $e) {
                        if (app()->environment('testing')) {
                            throw $e;
                        }

                        Notification::make()
                            ->title('Adjustment error')
                            ->body($e->getMessage())
                            ->danger()
                            ->send();

                        return;
                    }

                    $newBalance = (float) $wallet->fresh()->balance;

                    AdminAudit::record(
                        'customer.balance_adjustment',
                        sprintf('%s %.2f %s for customer #%d (%s)', ucfirst($direction), $amount, $currency, $user->id, $reason),
                        $user,
                        [
                            'currency' => $currency,
                            'direction' => $direction,
                            'amount' => $amount,
                            'reason' => $reason,
                            'tx_ref' => $tx->tx_ref,
                            'new_balance' => $newBalance,
                        ],
                    );

                    Notification::make()
                        ->title('Wallet balance adjusted')
                        ->body(sprintf('Successfully recorded %s of %.2f %s. New balance: %.2f %s.', $direction, $amount, $currency, $newBalance, $currency))
                        ->success()
                        ->send();
                }),
            Action::make('clearPinLock')
                ->label('Lift PIN lock')
                ->icon(Heroicon::OutlinedLockOpen)
                ->color('gray')
                ->visible($canManage)
                ->requiresConfirmation()
                ->modalDescription('For a customer locked out after too many wrong PINs, once you are sure it is really them.')
                ->action(function (): void {
                    $user = $this->customer();
                    TransactionPin::clearLock($user);
                    AdminAudit::record('customer.pin_unlock', 'Lifted the PIN lock of customer #'.$user->id, $user);
                    Notification::make()->title('PIN lock lifted')->success()->send();
                }),
        ];
    }

    private function customer(): User
    {
        /** @var User $user */
        $user = $this->getRecord();

        return $user;
    }
}
