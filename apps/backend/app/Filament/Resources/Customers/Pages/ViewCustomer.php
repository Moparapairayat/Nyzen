<?php

namespace App\Filament\Resources\Customers\Pages;

use App\Filament\Resources\Customers\CustomerResource;
use App\Models\User;
use App\Support\AdminAudit;
use App\Support\TransactionPin;
use Filament\Actions\Action;
use Filament\Forms\Components\Textarea;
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
