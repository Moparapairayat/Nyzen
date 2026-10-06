<?php

namespace App\Filament\Resources\Customers\Pages;

use App\Filament\Resources\Customers\CustomerResource;
use App\Models\Country;
use App\Models\KycSubmission;
use App\Models\User;
use App\Models\Wallet;
use App\Services\UserNotificationService;
use App\Services\WalletCurrencyService;
use App\Services\WalletFlowService;
use App\Support\AdminAudit;
use App\Support\TransactionPin;
use Filament\Actions\Action;
use Filament\Actions\ActionGroup;
use Filament\Forms\Components\CheckboxList;
use Filament\Forms\Components\DatePicker;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\Textarea;
use Filament\Forms\Components\TextInput;
use Filament\Notifications\Notification;
use Filament\Resources\Pages\ViewRecord;
use Filament\Schemas\Components\Grid;
use Filament\Support\Icons\Heroicon;
use Illuminate\Support\Facades\Password;

/**
 * One customer in full. Owner and operations can suspend or reactivate the account, edit profile,
 * adjust balances, and manage security/KYC credentials; support and compliance only look.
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
        ]);

        return implode('  •  ', $parts);
    }

    protected function getHeaderActions(): array
    {
        $canManage = fn (): bool => AdminAudit::may('customers.manage');

        return [
            // 1. Edit Profile Action
            Action::make('editProfile')
                ->label('Edit profile')
                ->icon(Heroicon::OutlinedPencilSquare)
                ->color('primary')
                ->visible($canManage)
                ->modalHeading('Edit customer profile')
                ->modalDescription('Update customer contact, personal details, and residential address. Changes are written to the audit log.')
                ->fillForm(function (): array {
                    $user = $this->customer();

                    return [
                        'name' => $user->name,
                        'username' => $user->username,
                        'email' => $user->email,
                        'phone' => $user->phone,
                        'country_code' => strtoupper((string) ($user->country_code ?: 'BD')),
                        'date_of_birth' => $user->date_of_birth?->format('Y-m-d'),
                        'gender' => $user->gender,
                        'address' => $user->address,
                        'city' => $user->city,
                        'state' => $user->state,
                        'zip' => $user->zip,
                    ];
                })
                ->schema([
                    Grid::make(2)->schema([
                        TextInput::make('name')
                            ->label('Full Name')
                            ->required()
                            ->maxLength(100),
                        TextInput::make('username')
                            ->label('Username')
                            ->prefix('@')
                            ->nullable()
                            ->maxLength(50),
                        TextInput::make('email')
                            ->label('Email Address')
                            ->email()
                            ->required(),
                        TextInput::make('phone')
                            ->label('Phone Number')
                            ->tel()
                            ->nullable()
                            ->maxLength(25),
                        Select::make('country_code')
                            ->label('Country')
                            ->options(fn (): array => Country::query()->where('is_active', true)->pluck('name', 'code')->all() ?: ['BD' => 'Bangladesh'])
                            ->searchable()
                            ->default('BD'),
                        DatePicker::make('date_of_birth')
                            ->label('Date of Birth')
                            ->nullable(),
                        Select::make('gender')
                            ->label('Gender')
                            ->options([
                                'male' => 'Male',
                                'female' => 'Female',
                                'other' => 'Other',
                            ])
                            ->nullable(),
                        TextInput::make('zip')
                            ->label('Postal / Zip Code')
                            ->nullable()
                            ->maxLength(20),
                        TextInput::make('address')
                            ->label('Street Address')
                            ->columnSpanFull()
                            ->nullable()
                            ->maxLength(255),
                        TextInput::make('city')
                            ->label('City')
                            ->nullable()
                            ->maxLength(100),
                        TextInput::make('state')
                            ->label('State / Division')
                            ->nullable()
                            ->maxLength(100),
                    ]),
                ])
                ->action(function (array $data): void {
                    $user = $this->customer();
                    $old = [
                        'name' => $user->name,
                        'username' => $user->username,
                        'email' => $user->email,
                        'phone' => $user->phone,
                        'address' => $user->address,
                    ];

                    $user->update([
                        'name' => trim((string) $data['name']),
                        'username' => filled($data['username']) ? trim((string) $data['username']) : null,
                        'email' => trim((string) $data['email']),
                        'phone' => filled($data['phone']) ? trim((string) $data['phone']) : null,
                        'country_code' => filled($data['country_code']) ? strtoupper((string) $data['country_code']) : null,
                        'date_of_birth' => $data['date_of_birth'] ?? null,
                        'gender' => $data['gender'] ?? null,
                        'address' => filled($data['address']) ? trim((string) $data['address']) : null,
                        'city' => filled($data['city']) ? trim((string) $data['city']) : null,
                        'state' => filled($data['state']) ? trim((string) $data['state']) : null,
                        'zip' => filled($data['zip']) ? trim((string) $data['zip']) : null,
                    ]);

                    AdminAudit::record('customer.profile_update', 'Updated profile for customer #'.$user->id, $user, [
                        'old' => $old,
                        'new' => array_intersect_key($data, $old),
                    ]);

                    Notification::make()->title('Customer profile updated successfully')->success()->send();
                }),

            // 2. Adjust Balance Action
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

            // 3. Suspend Account Action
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

            // 4. Reactivate Account Action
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

            // 5. More Actions Dropdown
            ActionGroup::make([
                // A: Lift PIN Lock
                Action::make('clearPinLock')
                    ->label('Lift PIN lock')
                    ->icon(Heroicon::OutlinedLockOpen)
                    ->color('gray')
                    ->visible($canManage)
                    ->requiresConfirmation()
                    ->modalDescription('For a customer locked out after too many wrong PIN guesses. This clears the rate limit so they can try again.')
                    ->action(function (): void {
                        $user = $this->customer();
                        TransactionPin::clearLock($user);
                        AdminAudit::record('customer.pin_unlock', 'Lifted the PIN lock of customer #'.$user->id, $user);
                        Notification::make()->title('PIN lock lifted')->success()->send();
                    }),

                // B: Reset / Wipe Transaction PIN
                Action::make('resetPin')
                    ->label('Reset transaction PIN')
                    ->icon(Heroicon::OutlinedKey)
                    ->color('warning')
                    ->visible($canManage)
                    ->requiresConfirmation()
                    ->modalHeading('Reset transaction PIN')
                    ->modalDescription('This wipes the customer transaction PIN so they will be prompted to set a new 4-digit PIN in the mobile app.')
                    ->action(function (): void {
                        $user = $this->customer();
                        $user->forceFill(['transaction_pin' => null])->save();
                        TransactionPin::clearLock($user);
                        AdminAudit::record('customer.pin_reset', 'Reset transaction PIN for customer #'.$user->id, $user);
                        Notification::make()->title('Transaction PIN has been reset')->success()->send();
                    }),

                // C: Send Password Reset Link
                Action::make('sendPasswordReset')
                    ->label('Send password reset email')
                    ->icon(Heroicon::OutlinedEnvelope)
                    ->color('gray')
                    ->visible($canManage)
                    ->requiresConfirmation()
                    ->modalHeading('Send password reset link')
                    ->modalDescription('Send an official password reset email link to the customer email address.')
                    ->action(function (): void {
                        $user = $this->customer();
                        try {
                            Password::sendResetLink(['email' => $user->email]);
                            AdminAudit::record('customer.password_reset_sent', 'Sent password reset link to customer #'.$user->id, $user);
                            Notification::make()->title('Password reset email sent')->success()->send();
                        } catch (\Throwable $e) {
                            Notification::make()->title('Failed to send reset email')->body($e->getMessage())->danger()->send();
                        }
                    }),

                // D: Toggle Email Verification
                Action::make('toggleEmailVerified')
                    ->label(fn (): string => $this->customer()->email_verified_at ? 'Mark email unverified' : 'Mark email verified')
                    ->icon(Heroicon::OutlinedCheckBadge)
                    ->color('gray')
                    ->visible($canManage)
                    ->requiresConfirmation()
                    ->action(function (): void {
                        $user = $this->customer();
                        $newState = $user->email_verified_at ? null : now();
                        $user->forceFill(['email_verified_at' => $newState])->save();
                        AdminAudit::record('customer.email_verification_toggle', 'Toggled email verification for customer #'.$user->id, $user, ['verified' => (bool) $newState]);
                        Notification::make()->title($newState ? 'Email marked as verified' : 'Email marked as unverified')->success()->send();
                    }),

                // E: Force Sign-Out All Devices
                Action::make('forceSignOut')
                    ->label('Force sign-out all devices')
                    ->icon(Heroicon::OutlinedArrowRightStartOnRectangle)
                    ->color('danger')
                    ->visible($canManage)
                    ->requiresConfirmation()
                    ->modalDescription('Revoke all active login sessions immediately. The customer must sign in again.')
                    ->action(function (): void {
                        $user = $this->customer();
                        $user->tokens()->delete();
                        AdminAudit::record('customer.force_logout', 'Revoked all sessions for customer #'.$user->id, $user);
                        Notification::make()->title('Customer signed out of all devices')->success()->send();
                    }),

                // F: Override KYC Status
                Action::make('overrideKyc')
                    ->label('Override KYC status')
                    ->icon(Heroicon::OutlinedShieldCheck)
                    ->color('primary')
                    ->visible($canManage)
                    ->modalHeading('Manual KYC Status Override')
                    ->modalDescription('Manually update customer KYC verification decision and tier.')
                    ->schema([
                        Select::make('status')
                            ->label('Decision Status')
                            ->options([
                                'approved' => 'Approved (Verified)',
                                'in_review' => 'In Review (Pending)',
                                'rejected' => 'Rejected (Declined)',
                            ])
                            ->required()
                            ->default('approved'),
                        Select::make('tier')
                            ->label('KYC Tier')
                            ->options([
                                1 => 'Tier 1 (Standard / Basic)',
                                2 => 'Tier 2 (Enhanced / Advanced)',
                            ])
                            ->default(1)
                            ->required(),
                        Textarea::make('reason')
                            ->label('Admin Audit Reason')
                            ->placeholder('e.g. Manually verified physical passport or resolved facial recognition lighting issue.')
                            ->required(),
                    ])
                    ->action(function (array $data): void {
                        $user = $this->customer();
                        $status = (string) $data['status'];
                        $tier = (int) $data['tier'];
                        $reason = trim((string) $data['reason']);

                        $submission = KycSubmission::query()->where('user_id', $user->id)->latest('id')->first();
                        if (! $submission instanceof KycSubmission) {
                            $submission = new KycSubmission();
                            $submission->user_id = $user->id;
                            $submission->provider = 'manual_admin';
                        }

                        $submission->status = $status;
                        $submission->tier = $tier;
                        $submission->reviewed_at = now();
                        $submission->reviewed_by = AdminAudit::admin()?->id;
                        if ($status === 'rejected') {
                            $submission->rejection_reason = $reason;
                        }
                        $submission->save();

                        AdminAudit::record('customer.kyc_override', 'Manually changed KYC to '.$status.' for customer #'.$user->id, $user, [
                            'status' => $status,
                            'tier' => $tier,
                            'reason' => $reason,
                        ]);

                        Notification::make()->title('KYC status updated to '.strtoupper($status))->success()->send();
                    }),

                // G: Send Direct Notification / Alert
                Action::make('sendNotification')
                    ->label('Send notification / alert')
                    ->icon(Heroicon::OutlinedBellAlert)
                    ->color('warning')
                    ->visible($canManage)
                    ->modalHeading('Send Direct Customer Notification')
                    ->modalDescription('Dispatch an instant in-app notification, mobile push alert, or email message directly to this customer.')
                    ->schema([
                        TextInput::make('title')
                            ->label('Notification Title')
                            ->required()
                            ->maxLength(120)
                            ->placeholder('e.g. Account Security Alert or KYC Update'),
                        Textarea::make('message')
                            ->label('Message Body')
                            ->required()
                            ->rows(4)
                            ->placeholder('Enter the message text to be delivered to the customer...'),
                        Select::make('type')
                            ->label('Category / Priority')
                            ->options([
                                'system' => 'System Notice (General)',
                                'security' => 'Security Alert (High Priority)',
                                'kyc' => 'KYC & Verification Alert',
                                'promo' => 'Announcement / Promo',
                            ])
                            ->default('system')
                            ->required(),
                        CheckboxList::make('channels')
                            ->label('Delivery Channels')
                            ->options([
                                'in_app' => 'In-App Notification Feed',
                                'push' => 'Mobile Push Notification (OneSignal)',
                                'email' => 'Customer Email Notification',
                            ])
                            ->default(['in_app', 'push'])
                            ->required(),
                    ])
                    ->action(function (array $data): void {
                        $user = $this->customer();
                        $channels = (array) ($data['channels'] ?? ['in_app']);
                        $sendInApp = in_array('in_app', $channels, true);
                        $sendPush = in_array('push', $channels, true);
                        $sendEmail = in_array('email', $channels, true);
                        $type = (string) $data['type'];
                        $title = trim((string) $data['title']);
                        $message = trim((string) $data['message']);

                        try {
                            /** @var UserNotificationService $notifier */
                            $notifier = app(UserNotificationService::class);
                            $notifier->notify(
                                $user,
                                $title,
                                $message,
                                [
                                    'category' => 'admin_direct',
                                    'type' => $type,
                                    'admin_id' => AdminAudit::admin()?->id,
                                    'admin_name' => AdminAudit::admin()?->name,
                                ],
                                [
                                    'send_in_app' => $sendInApp,
                                    'send_push' => $sendPush,
                                    'send_email' => $sendEmail,
                                ]
                            );

                            AdminAudit::record('customer.direct_notification', 'Sent notification "'.$title.'" to customer #'.$user->id, $user, [
                                'title' => $title,
                                'message' => $message,
                                'type' => $type,
                                'channels' => $channels,
                            ]);

                            Notification::make()
                                ->title('Notification dispatched successfully')
                                ->body('Channels: '.implode(', ', $channels))
                                ->success()
                                ->send();
                        } catch (\Throwable $e) {
                            Notification::make()
                                ->title('Failed to send notification')
                                ->body($e->getMessage())
                                ->danger()
                                ->send();
                        }
                    }),

                // H: Add Internal Admin Note
                Action::make('addNote')
                    ->label('Add internal note')
                    ->icon(Heroicon::OutlinedChatBubbleBottomCenterText)
                    ->color('primary')
                    ->visible($canManage)
                    ->modalHeading('Add Internal Admin Note')
                    ->modalDescription('Add a private note or compliance remark to this customer account. This is strictly internal and never visible to the customer.')
                    ->schema([
                        Select::make('importance')
                            ->label('Importance / Flag')
                            ->options([
                                'normal' => 'Normal Note',
                                'important' => 'Important (Flagged)',
                                'critical' => 'Critical (High Attention / Risk)',
                            ])
                            ->default('normal')
                            ->required(),
                        Textarea::make('note')
                            ->label('Internal Note')
                            ->required()
                            ->rows(4)
                            ->placeholder('Enter internal observation, phone call notes, verification findings...'),
                    ])
                    ->action(function (array $data): void {
                        $user = $this->customer();
                        $note = trim((string) $data['note']);
                        $importance = (string) $data['importance'];
                        $admin = AdminAudit::admin();

                        AdminAudit::record('customer.internal_note', 'Admin Note: '.mb_substr($note, 0, 80), $user, [
                            'note' => $note,
                            'importance' => $importance,
                            'admin_id' => $admin?->id,
                            'admin_name' => $admin?->name,
                            'admin_email' => $admin?->email,
                        ]);

                        Notification::make()
                            ->title('Internal note saved successfully')
                            ->success()
                            ->send();
                    }),
            ])
                ->label('More actions')
                ->icon(Heroicon::OutlinedEllipsisVertical)
                ->button()
                ->color('gray'),
        ];
    }

    private function customer(): User
    {
        /** @var User $user */
        $user = $this->getRecord();

        return $user;
    }
}
