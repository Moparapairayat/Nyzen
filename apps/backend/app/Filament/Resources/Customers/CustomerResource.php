<?php

namespace App\Filament\Resources\Customers;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\Pages\ListCustomers;
use App\Filament\Resources\Customers\Pages\ViewCustomer;
use App\Models\AdminAuditLog;
use App\Models\BankBeneficiary;
use App\Models\KycSubmission;
use App\Models\SupportTicket;
use App\Models\Transaction;
use App\Models\TrustedDevice;
use App\Models\User;
use App\Models\UserBankAccount;
use App\Models\UserDeviceToken;
use App\Models\VirtualCard;
use App\Models\Wallet;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use BackedEnum;
use Filament\Actions\ViewAction;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Grid;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Components\Tabs;
use Filament\Schemas\Components\Tabs\Tab;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\RateLimiter;
use UnitEnum;

/** Customers: found by name, email, phone, username or wallet id, and seen in full on one page. */
class CustomerResource extends Resource
{
    use GuardedByAbility;

    protected static ?string $model = User::class;

    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedUsers;

    protected static string|UnitEnum|null $navigationGroup = 'Customers';

    protected static ?string $navigationLabel = 'Customers';

    protected static ?string $modelLabel = 'customer';

    protected static ?string $slug = 'customers';

    protected static ?string $recordTitleAttribute = 'name';

    public static function getGloballySearchableAttributes(): array
    {
        return ['name', 'username', 'email', 'phone', 'wallet_id'];
    }

    public static function getGlobalSearchResultDetails(\Illuminate\Database\Eloquent\Model $record): array
    {
        /** @var User $record */
        return array_filter([
            'Email' => $record->email,
            'Phone' => $record->phone,
            'Username' => $record->username ? '@'.$record->username : null,
            'Wallet' => $record->wallet_id,
        ]);
    }

    protected static function ability(): string
    {
        return 'customers.view';
    }

    public static function table(Table $table): Table
    {
        return $table
            ->defaultSort('id', 'desc')
            ->columns([
                TextColumn::make('id')->label('#'),
                TextColumn::make('name')->label('Name')->searchable()
                    ->description(fn (User $user): string => '@'.(string) $user->username),
                TextColumn::make('email')->searchable()->copyable(),
                TextColumn::make('phone')->searchable()->copyable(),
                TextColumn::make('wallet_id')->label('Wallet ID')->searchable()->toggleable(isToggledHiddenByDefault: true),
                TextColumn::make('kyc')->label('Identity')->badge()
                    ->state(fn (User $user): string => KycSubmission::effectiveStatusForUser((int) $user->id))
                    ->color(fn (string $state): string => match (true) {
                        KycSubmission::isApprovedStatus($state) => 'success',
                        in_array($state, ['rejected', 'declined'], true) => 'danger',
                        $state === 'not_started' => 'gray',
                        default => 'warning',
                    }),
                TextColumn::make('account_status')->label('Account')->badge()
                    ->color(fn (?string $state): string => $state === 'active' ? 'success' : 'danger'),
                TextColumn::make('created_at')->label('Joined')->since(),
            ])
            ->filters([
                SelectFilter::make('account_status')->label('Account')->options(['active' => 'Active', 'suspended' => 'Suspended', 'closed' => 'Closed']),
            ])
            ->recordActions([
                ViewAction::make(),
            ]);
    }

    public static function infolist(Schema $schema): Schema
    {
        return $schema
            ->columns(1)
            ->components([
                Section::make()
                    ->columnSpanFull()
                    ->columns(['default' => 1, 'sm' => 2, 'lg' => 4])
                    ->schema([
                        TextEntry::make('bdt_balance')
                            ->label('BDT Balance')
                            ->icon(Heroicon::OutlinedBanknotes)
                            ->iconColor('success')
                            ->state(fn (User $user): string => '৳ '.number_format((float) ($user->wallets->firstWhere('currency', 'BDT')?->balance ?? 0), 2))
                            ->weight('bold')
                            ->color('success'),

                        TextEntry::make('usd_balance')
                            ->label('USD Balance')
                            ->icon(Heroicon::OutlinedCurrencyDollar)
                            ->iconColor('primary')
                            ->state(fn (User $user): string => '$ '.number_format((float) ($user->wallets->firstWhere('currency', 'USD')?->balance ?? 0), 2))
                            ->weight('bold')
                            ->color('primary'),

                        TextEntry::make('virtual_cards_stat')
                            ->label('Virtual Cards')
                            ->icon(Heroicon::OutlinedCreditCard)
                            ->iconColor('warning')
                            ->state(function (User $user): string {
                                $active = $user->virtualCards()->where('status', 'active')->count();
                                $total = $user->virtualCards()->count();

                                return "{$active} Active / {$total} Total";
                            })
                            ->weight('bold'),

                        TextEntry::make('kyc_stat')
                            ->label('KYC Compliance')
                            ->icon(Heroicon::OutlinedShieldCheck)
                            ->state(function (User $user): string {
                                $status = KycSubmission::effectiveStatusForUser((int) $user->id);
                                $kyc = KycSubmission::effectiveForUser((int) $user->id);
                                $tier = $kyc?->tier ? 'Tier '.$kyc->tier : 'Tier Basic';

                                return strtoupper(str_replace('_', ' ', $status))." ({$tier})";
                            })
                            ->badge()
                            ->color(fn (User $user): string => match (KycSubmission::effectiveStatusForUser((int) $user->id)) {
                                'approved', 'verified' => 'success',
                                'in_review', 'pending' => 'warning',
                                'rejected', 'declined' => 'danger',
                                default => 'gray',
                            }),
                    ]),

                Tabs::make('Customer360')
                    ->columnSpanFull()
                    ->tabs([
                        Tab::make('Overview')
                            ->icon(Heroicon::OutlinedUser)
                            ->schema([
                                Grid::make(['default' => 1, 'lg' => 3])
                                    ->schema([
                                        Section::make('Personal & Contact Information')
                                            ->description('Basic customer profile, contact points, and verified residence.')
                                            ->icon(Heroicon::OutlinedUser)
                                            ->columns(['default' => 1, 'sm' => 2])
                                            ->columnSpan(['default' => 1, 'lg' => 2])
                                            ->schema([
                                                TextEntry::make('name')
                                                    ->label('Full Name')
                                                    ->icon(Heroicon::OutlinedUser)
                                                    ->weight('bold'),

                                                TextEntry::make('username')
                                                    ->label('Username')
                                                    ->prefix('@')
                                                    ->icon(Heroicon::OutlinedAtSymbol)
                                                    ->placeholder('No username set'),

                                                TextEntry::make('email')
                                                    ->label('Email Address')
                                                    ->icon(Heroicon::OutlinedEnvelope)
                                                    ->copyable()
                                                    ->suffix(fn (User $user): string => $user->email_verified_at ? ' (Verified)' : ' (Unverified)')
                                                    ->color(fn (User $user): string => $user->email_verified_at ? 'success' : 'gray'),

                                                TextEntry::make('phone')
                                                    ->label('Phone Number')
                                                    ->icon(Heroicon::OutlinedPhone)
                                                    ->copyable()
                                                    ->placeholder('-'),

                                                TextEntry::make('wallet_id')
                                                    ->label('Wallet ID')
                                                    ->icon(Heroicon::OutlinedIdentification)
                                                    ->copyable()
                                                    ->badge()
                                                    ->color('gray'),

                                                TextEntry::make('country_code')
                                                    ->label('Country')
                                                    ->icon(Heroicon::OutlinedGlobeAmericas)
                                                    ->state(fn (User $user): string => strtoupper((string) ($user->country_code ?: 'BD'))),

                                                TextEntry::make('date_of_birth')
                                                    ->label('Date of Birth')
                                                    ->icon(Heroicon::OutlinedCalendar)
                                                    ->date('d M, Y')
                                                    ->placeholder('-'),

                                                TextEntry::make('gender')
                                                    ->label('Gender')
                                                    ->icon(Heroicon::OutlinedUserCircle)
                                                    ->state(fn (User $user): string => ucfirst((string) ($user->gender ?: '-')))
                                                    ->placeholder('-'),

                                                TextEntry::make('full_address')
                                                    ->label('Residential Address')
                                                    ->icon(Heroicon::OutlinedMapPin)
                                                    ->columnSpanFull()
                                                    ->state(function (User $user): string {
                                                        $parts = array_filter([$user->address, $user->city, $user->state, $user->zip]);

                                                        return count($parts) > 0 ? implode(', ', $parts) : 'No address provided';
                                                    }),
                                            ]),

                                        Section::make('Security & Account Health')
                                            ->description('Account status, PIN security, and sign-in status.')
                                            ->icon(Heroicon::OutlinedLockClosed)
                                            ->columns(1)
                                            ->columnSpan(['default' => 1, 'lg' => 1])
                                            ->schema([
                                                TextEntry::make('account_status')
                                                    ->label('Account Status')
                                                    ->badge()
                                                    ->color(fn (?string $state): string => match ($state) {
                                                        'active' => 'success',
                                                        'suspended' => 'danger',
                                                        default => 'gray',
                                                    })
                                                    ->state(fn (User $user): string => strtoupper((string) $user->account_status)),

                                                TextEntry::make('account_closure_reason')
                                                    ->label('Suspension Reason')
                                                    ->visible(fn (User $user): bool => filled($user->account_closure_reason))
                                                    ->state(fn (User $user): ?string => $user->account_closure_reason)
                                                    ->color('danger'),

                                                TextEntry::make('pin_status')
                                                    ->label('Transaction PIN')
                                                    ->badge()
                                                    ->state(function (User $user): string {
                                                        if (empty($user->transaction_pin)) {
                                                            return 'Not Configured';
                                                        }
                                                        if (RateLimiter::tooManyAttempts('transaction-pin:'.$user->id, TransactionPin::MAX_ATTEMPTS)) {
                                                            return 'PIN Locked';
                                                        }

                                                        return 'Protected & Active';
                                                    })
                                                    ->color(function (User $user): string {
                                                        if (empty($user->transaction_pin)) {
                                                            return 'gray';
                                                        }
                                                        if (RateLimiter::tooManyAttempts('transaction-pin:'.$user->id, TransactionPin::MAX_ATTEMPTS)) {
                                                            return 'danger';
                                                        }

                                                        return 'success';
                                                    }),

                                                TextEntry::make('biometric_status')
                                                    ->label('Biometric Login')
                                                    ->badge()
                                                    ->state(fn (User $user): string => $user->biometric_enabled ? 'Enabled' : 'Disabled')
                                                    ->color(fn (User $user): string => $user->biometric_enabled ? 'success' : 'gray'),

                                                TextEntry::make('created_at')
                                                    ->label('Account Created')
                                                    ->icon(Heroicon::OutlinedCalendar)
                                                    ->dateTime('M d, Y • h:i A'),

                                                TextEntry::make('last_login_at')
                                                    ->label('Last Activity')
                                                    ->icon(Heroicon::OutlinedClock)
                                                    ->since()
                                                    ->placeholder('Never signed in'),
                                            ]),
                                    ]),
                            ]),

                        Tab::make('Wallets & Balances')
                            ->icon(Heroicon::OutlinedBanknotes)
                            ->badge(fn (User $user): string => (string) $user->wallets()->count())
                            ->schema([
                                Section::make('Multi-Currency Accounts')
                                    ->description('All customer fiat and crypto wallets with current available balances.')
                                    ->icon(Heroicon::OutlinedBanknotes)
                                    ->columnSpanFull()
                                    ->schema([
                                        RepeatableEntry::make('wallets')
                                            ->label('')
                                            ->columns(['default' => 1, 'sm' => 3])
                                            ->schema([
                                                TextEntry::make('currency')
                                                    ->label('Currency Wallet')
                                                    ->weight('bold')
                                                    ->badge()
                                                    ->color(fn (string $state): string => match ($state) {
                                                        'BDT' => 'success',
                                                        'USD' => 'primary',
                                                        'EUR', 'GBP' => 'warning',
                                                        'USDT' => 'success',
                                                        default => 'gray',
                                                    }),

                                                TextEntry::make('balance_shown')
                                                    ->label('Available Balance')
                                                    ->weight('bold')
                                                    ->state(fn (Wallet $wallet): string => number_format(
                                                        app(WalletFlowService::class)->displayBalance($wallet, (string) $wallet->currency),
                                                        2,
                                                    ).' '.$wallet->currency),

                                                TextEntry::make('status')
                                                    ->label('Status')
                                                    ->badge()
                                                    ->color(fn (string $state): string => $state === 'active' ? 'success' : 'danger'),
                                            ]),
                                    ]),
                            ]),

                        Tab::make('Virtual Cards')
                            ->icon(Heroicon::OutlinedCreditCard)
                            ->badge(fn (User $user): string => (string) $user->virtualCards()->count())
                            ->schema([
                                Section::make('Issued Virtual Cards')
                                    ->description('Digital debit cards issued for global and online payments.')
                                    ->icon(Heroicon::OutlinedCreditCard)
                                    ->columnSpanFull()
                                    ->schema([
                                        RepeatableEntry::make('virtualCards')
                                            ->label('')
                                            ->columns(['default' => 1, 'sm' => 2, 'md' => 5])
                                            ->schema([
                                                TextEntry::make('name')
                                                    ->label('Card Name')
                                                    ->weight('bold'),

                                                TextEntry::make('last4')
                                                    ->label('Card Number')
                                                    ->prefix('•••• ')
                                                    ->fontFamily('mono')
                                                    ->weight('bold'),

                                                TextEntry::make('kind')
                                                    ->label('Type')
                                                    ->badge()
                                                    ->state(fn (VirtualCard $card): string => $card->kind === 'one_time' ? 'One-time' : 'Reloadable')
                                                    ->color('gray'),

                                                TextEntry::make('balance')
                                                    ->label('Balance')
                                                    ->weight('bold')
                                                    ->state(fn (VirtualCard $card): string => number_format((float) $card->balance, 2).' '.$card->currency),

                                                TextEntry::make('status')
                                                    ->label('Status')
                                                    ->badge()
                                                    ->color(fn (string $state): string => match (strtolower($state)) {
                                                        'active' => 'success',
                                                        'frozen', 'paused' => 'warning',
                                                        'terminated', 'canceled', 'blocked' => 'danger',
                                                        default => 'gray',
                                                    }),
                                            ])
                                            ->placeholder('No virtual cards issued for this customer yet.'),
                                    ]),
                            ]),

                        Tab::make('Identity & KYC')
                            ->icon(Heroicon::OutlinedShieldCheck)
                            ->badge(fn (User $user): string => strtoupper(str_replace('_', ' ', KycSubmission::effectiveStatusForUser((int) $user->id))))
                            ->schema([
                                Section::make('KYC & Compliance Verification')
                                    ->description('Customer identity verification details and status.')
                                    ->icon(Heroicon::OutlinedShieldCheck)
                                    ->columns(['default' => 1, 'sm' => 2, 'md' => 3])
                                    ->columnSpanFull()
                                    ->schema([
                                        TextEntry::make('kyc_status')
                                            ->label('Verification Status')
                                            ->badge()
                                            ->state(fn (User $user): string => strtoupper(str_replace('_', ' ', KycSubmission::effectiveStatusForUser((int) $user->id))))
                                            ->color(fn (User $user): string => match (KycSubmission::effectiveStatusForUser((int) $user->id)) {
                                                'approved', 'verified' => 'success',
                                                'in_review', 'pending' => 'warning',
                                                'rejected', 'declined' => 'danger',
                                                default => 'gray',
                                            }),

                                        TextEntry::make('kyc_provider')
                                            ->label('Provider')
                                            ->icon(Heroicon::OutlinedCpuChip)
                                            ->state(fn (User $user): string => strtoupper((string) (KycSubmission::effectiveForUser((int) $user->id)?->provider ?? 'Didit'))),

                                        TextEntry::make('kyc_tier')
                                            ->label('KYC Tier')
                                            ->badge()
                                            ->color('primary')
                                            ->state(function (User $user): string {
                                                $kyc = KycSubmission::effectiveForUser((int) $user->id);

                                                return $kyc?->tier ? 'Tier '.$kyc->tier : 'Tier Basic';
                                            }),

                                        TextEntry::make('kyc_risk')
                                            ->label('Risk Level & Score')
                                            ->badge()
                                            ->state(function (User $user): string {
                                                $kyc = KycSubmission::effectiveForUser((int) $user->id);
                                                $level = $kyc?->risk_level ?? 'low';
                                                $score = $kyc?->risk_score ?? 0;

                                                return ucfirst($level)." (Score: {$score})";
                                            })
                                            ->color(fn (User $user): string => match (strtolower((string) (KycSubmission::effectiveForUser((int) $user->id)?->risk_level ?? 'low'))) {
                                                'high', 'critical' => 'danger',
                                                'medium' => 'warning',
                                                default => 'success',
                                            }),

                                        TextEntry::make('document_type')
                                            ->label('Document Submitted')
                                            ->icon(Heroicon::OutlinedDocumentText)
                                            ->state(function (User $user): string {
                                                $kyc = KycSubmission::effectiveForUser((int) $user->id);

                                                return $kyc?->document_type ? ucwords(str_replace('_', ' ', $kyc->document_type)) : 'National ID / Passport';
                                            }),

                                        TextEntry::make('kyc_reviewed')
                                            ->label('Decision Time')
                                            ->icon(Heroicon::OutlinedCalendarDays)
                                            ->state(fn (User $user): ?string => KycSubmission::effectiveForUser((int) $user->id)?->reviewed_at?->toDayDateTimeString())
                                            ->placeholder('Pending review'),

                                        TextEntry::make('rejection_reason')
                                            ->label('Rejection Note')
                                            ->columnSpanFull()
                                            ->visible(fn (User $user): bool => filled(KycSubmission::effectiveForUser((int) $user->id)?->rejection_reason))
                                            ->state(fn (User $user): ?string => KycSubmission::effectiveForUser((int) $user->id)?->rejection_reason)
                                            ->color('danger'),
                                    ]),
                            ]),

                        Tab::make('Transactions')
                            ->icon(Heroicon::OutlinedClock)
                            ->badge(fn (User $user): string => (string) $user->transactions()->count())
                            ->schema([
                                Section::make('Latest Transactions')
                                    ->description('Detailed account ledger and transaction movements.')
                                    ->icon(Heroicon::OutlinedClock)
                                    ->columnSpanFull()
                                    ->schema([
                                        RepeatableEntry::make('latest_transactions')
                                            ->label('')
                                            ->columns(['default' => 1, 'sm' => 2, 'md' => 5])
                                            ->state(fn (User $user) => Transaction::query()->where('user_id', $user->id)->latest('id')->limit(20)->get())
                                            ->schema([
                                                TextEntry::make('tx_ref')
                                                    ->label('Reference')
                                                    ->fontFamily('mono')
                                                    ->copyable(),

                                                TextEntry::make('type')
                                                    ->label('Type')
                                                    ->badge()
                                                    ->color('gray'),

                                                TextEntry::make('amount')
                                                    ->label('Amount')
                                                    ->weight('bold')
                                                    ->state(fn (Transaction $tx): string => ($tx->direction === 'credit' ? '+ ' : '− ').number_format(abs((float) $tx->amount), 2).' '.$tx->currency)
                                                    ->color(fn (Transaction $tx): string => $tx->direction === 'credit' ? 'success' : 'danger'),

                                                TextEntry::make('status')
                                                    ->label('Status')
                                                    ->badge()
                                                    ->color(fn (?string $state): string => match (strtolower((string) $state)) {
                                                        'success', 'completed' => 'success',
                                                        'pending', 'processing' => 'warning',
                                                        'failed', 'rejected', 'reversed' => 'danger',
                                                        default => 'gray',
                                                    }),

                                                TextEntry::make('created_at')
                                                    ->label('Date & Time')
                                                    ->since(),
                                            ])
                                            ->placeholder('No transactions recorded yet.'),
                                    ]),
                            ]),

                        Tab::make('Support Tickets')
                            ->icon(Heroicon::OutlinedTicket)
                            ->badge(fn (User $user): ?string => ($c = $user->supportTickets()->count()) > 0 ? (string) $c : null)
                            ->schema([
                                Section::make('Customer Support Tickets')
                                    ->description('All support inquiries, trouble tickets, and conversation threads opened by this customer.')
                                    ->icon(Heroicon::OutlinedTicket)
                                    ->columnSpanFull()
                                    ->schema([
                                        RepeatableEntry::make('support_tickets_list')
                                            ->label('')
                                            ->columns(['default' => 1, 'sm' => 2, 'md' => 6])
                                            ->state(fn (User $user) => $user->supportTickets()->with('replies')->latest('id')->limit(30)->get())
                                            ->schema([
                                                TextEntry::make('ticket')
                                                    ->label('Ticket #')
                                                    ->fontFamily('mono')
                                                    ->weight('bold')
                                                    ->copyable(),

                                                TextEntry::make('subject')
                                                    ->label('Subject')
                                                    ->columnSpan(['default' => 1, 'md' => 2])
                                                    ->weight('semibold'),

                                                TextEntry::make('priority')
                                                    ->label('Priority')
                                                    ->badge()
                                                    ->color(fn (?string $val): string => match (strtolower((string) $val)) {
                                                        'urgent', 'critical' => 'danger',
                                                        'high' => 'warning',
                                                        'medium' => 'info',
                                                        default => 'gray',
                                                    }),

                                                TextEntry::make('status')
                                                    ->label('Status')
                                                    ->badge()
                                                    ->color(fn (?string $val): string => match (strtolower((string) $val)) {
                                                        'open' => 'warning',
                                                        'in_progress', 'answered' => 'info',
                                                        'closed', 'resolved' => 'success',
                                                        default => 'gray',
                                                    }),

                                                TextEntry::make('replies_count')
                                                    ->label('Replies')
                                                    ->state(fn (?SupportTicket $t): string => $t ? $t->replies->count().' replies' : '0 replies'),

                                                TextEntry::make('last_reply_at')
                                                    ->label('Last Activity')
                                                    ->since()
                                                    ->placeholder('—'),
                                            ])
                                            ->placeholder('No support tickets submitted by this customer.'),
                                    ]),
                            ]),

                        Tab::make('Bank & Beneficiaries')
                            ->icon(Heroicon::OutlinedBuildingLibrary)
                            ->schema([
                                Grid::make(['default' => 1, 'lg' => 2])
                                    ->schema([
                                        Section::make('Linked Bank Accounts')
                                            ->description('Withdrawal and payout accounts linked by the customer.')
                                            ->icon(Heroicon::OutlinedBuildingLibrary)
                                            ->columnSpan(['default' => 1, 'lg' => 1])
                                            ->schema([
                                                RepeatableEntry::make('linked_bank_accounts')
                                                    ->label('')
                                                    ->columns(['default' => 1, 'sm' => 2])
                                                    ->state(fn (User $user) => $user->bankAccounts()->latest('id')->get())
                                                    ->schema([
                                                        TextEntry::make('bank_name')
                                                            ->label('Bank')
                                                            ->weight('bold'),

                                                        TextEntry::make('account_name')
                                                            ->label('Account Holder'),

                                                        TextEntry::make('account_number_display')
                                                            ->label('Account Number')
                                                            ->fontFamily('mono')
                                                            ->state(fn (?UserBankAccount $a): string => $a?->account_number_last4 ? '•••• '.$a->account_number_last4 : ($a?->account_number ? (string) $a->account_number : '—')),

                                                        TextEntry::make('currency')
                                                            ->label('Currency')
                                                            ->badge()
                                                            ->color('info'),

                                                        TextEntry::make('status')
                                                            ->label('Status')
                                                            ->badge()
                                                            ->color(fn (?string $s): string => match (strtolower((string) $s)) {
                                                                'active', 'verified' => 'success',
                                                                'pending' => 'warning',
                                                                default => 'gray',
                                                            }),

                                                        TextEntry::make('is_default')
                                                            ->label('Type')
                                                            ->badge()
                                                            ->state(fn (?UserBankAccount $a): string => $a?->is_default ? 'Primary Account' : 'Secondary')
                                                            ->color(fn (?UserBankAccount $a): string => $a?->is_default ? 'success' : 'gray'),
                                                    ])
                                                    ->placeholder('No linked bank accounts found.'),
                                            ]),

                                        Section::make('Saved Bank Beneficiaries')
                                            ->description('Frequently used recipient bank accounts.')
                                            ->icon(Heroicon::OutlinedUserGroup)
                                            ->columnSpan(['default' => 1, 'lg' => 1])
                                            ->schema([
                                                RepeatableEntry::make('bank_beneficiaries')
                                                    ->label('')
                                                    ->columns(['default' => 1, 'sm' => 2])
                                                    ->state(fn (User $user) => $user->bankBeneficiaries()->latest('id')->get())
                                                    ->schema([
                                                        TextEntry::make('beneficiary_name')
                                                            ->label('Recipient')
                                                            ->weight('bold'),

                                                        TextEntry::make('bank_name')
                                                            ->label('Bank'),

                                                        TextEntry::make('account_number_display')
                                                            ->label('Account Number')
                                                            ->fontFamily('mono')
                                                            ->state(fn (?BankBeneficiary $b): string => $b?->account_number_last4 ? '•••• '.$b->account_number_last4 : ($b?->account_number ? (string) $b->account_number : '—')),

                                                        TextEntry::make('country_code')
                                                            ->label('Country')
                                                            ->badge()
                                                            ->color('gray'),

                                                        TextEntry::make('is_active')
                                                            ->label('Status')
                                                            ->badge()
                                                            ->state(fn (?BankBeneficiary $b): string => $b?->is_active ? 'Active Beneficiary' : 'Inactive')
                                                            ->color(fn (?BankBeneficiary $b): string => $b?->is_active ? 'success' : 'gray'),

                                                        TextEntry::make('created_at')
                                                            ->label('Added')
                                                            ->since(),
                                                    ])
                                                    ->placeholder('No saved beneficiaries found.'),
                                            ]),
                                    ]),
                            ]),

                        Tab::make('Devices & Sessions')
                            ->icon(Heroicon::OutlinedDevicePhoneMobile)
                            ->schema([
                                Grid::make(['default' => 1, 'lg' => 3])
                                    ->schema([
                                        Section::make('Registered Device Tokens')
                                            ->description('Push notification tokens (OneSignal / FCM).')
                                            ->icon(Heroicon::OutlinedBell)
                                            ->columnSpan(['default' => 1, 'lg' => 1])
                                            ->schema([
                                                RepeatableEntry::make('push_device_tokens')
                                                    ->label('')
                                                    ->state(fn (User $user) => $user->deviceTokens()->latest('id')->get())
                                                    ->schema([
                                                        TextEntry::make('platform')
                                                            ->label('Platform')
                                                            ->badge()
                                                            ->color('primary'),

                                                        TextEntry::make('token_masked')
                                                            ->label('Token')
                                                            ->fontFamily('mono')
                                                            ->state(fn (?UserDeviceToken $t): string => $t?->token ? (mb_substr((string) $t->token, 0, 14).'•••'.mb_substr((string) $t->token, -8)) : '—'),

                                                        TextEntry::make('updated_at')
                                                            ->label('Registered')
                                                            ->since(),
                                                    ])
                                                    ->placeholder('No registered push devices.'),
                                            ]),

                                        Section::make('Trusted Devices (Biometrics)')
                                            ->description('Devices with biometric passkey authentication.')
                                            ->icon(Heroicon::OutlinedFingerPrint)
                                            ->columnSpan(['default' => 1, 'lg' => 1])
                                            ->schema([
                                                RepeatableEntry::make('trusted_devices_list')
                                                    ->label('')
                                                    ->state(fn (User $user) => $user->trustedDevices()->latest('id')->get())
                                                    ->schema([
                                                        TextEntry::make('name')
                                                            ->label('Device Name')
                                                            ->weight('bold'),

                                                        TextEntry::make('platform')
                                                            ->label('OS / Platform')
                                                            ->badge()
                                                            ->color('info'),

                                                        TextEntry::make('status')
                                                            ->label('Status')
                                                            ->badge()
                                                            ->state(fn (?TrustedDevice $d): string => $d?->revoked_at ? 'Revoked' : 'Active')
                                                            ->color(fn (?TrustedDevice $d): string => $d?->revoked_at ? 'danger' : 'success'),

                                                        TextEntry::make('last_used_at')
                                                            ->label('Last Active')
                                                            ->since()
                                                            ->placeholder('Never'),
                                                    ])
                                                    ->placeholder('No trusted biometric devices.'),
                                            ]),

                                        Section::make('Active Login Tokens (Sanctum)')
                                            ->description('Authorized API tokens and app sessions.')
                                            ->icon(Heroicon::OutlinedKey)
                                            ->columnSpan(['default' => 1, 'lg' => 1])
                                            ->schema([
                                                RepeatableEntry::make('sanctum_tokens_list')
                                                    ->label('')
                                                    ->state(fn (User $user) => $user->tokens()->latest('id')->get())
                                                    ->schema([
                                                        TextEntry::make('name')
                                                            ->label('Session Name')
                                                            ->weight('bold'),

                                                        TextEntry::make('last_used_at')
                                                            ->label('Last Used')
                                                            ->since()
                                                            ->placeholder('Never'),

                                                        TextEntry::make('created_at')
                                                            ->label('Signed In')
                                                            ->since()
                                                            ->placeholder('—'),
                                                    ])
                                                    ->placeholder('No active login sessions.'),
                                            ]),
                                    ]),
                            ]),

                        Tab::make('Admin Notes & Audit')
                            ->icon(Heroicon::OutlinedClipboardDocumentList)
                            ->badge(fn (User $user): ?string => ($c = AdminAuditLog::query()->where('subject_type', User::class)->where('subject_id', $user->id)->count()) > 0 ? (string) $c : null)
                            ->schema([
                                Section::make('Internal Admin Notes')
                                    ->description('Private notes, staff observations, and compliance flags. Hidden from customer.')
                                    ->icon(Heroicon::OutlinedChatBubbleBottomCenterText)
                                    ->columnSpanFull()
                                    ->schema([
                                        RepeatableEntry::make('admin_internal_notes')
                                            ->label('')
                                            ->columns(['default' => 1, 'sm' => 2, 'md' => 4])
                                            ->state(fn (User $user) => AdminAuditLog::query()
                                                ->where('subject_type', User::class)
                                                ->where('subject_id', $user->id)
                                                ->where('action', 'customer.internal_note')
                                                ->with('admin')
                                                ->latest('id')
                                                ->get())
                                            ->schema([
                                                TextEntry::make('importance')
                                                    ->label('Flag')
                                                    ->badge()
                                                    ->state(fn (?AdminAuditLog $l): string => strtoupper((string) ($l?->details['importance'] ?? 'normal')))
                                                    ->color(fn (?AdminAuditLog $l): string => match (strtolower((string) ($l?->details['importance'] ?? 'normal'))) {
                                                        'critical' => 'danger',
                                                        'important' => 'warning',
                                                        default => 'gray',
                                                    }),

                                                TextEntry::make('note_body')
                                                    ->label('Note Details')
                                                    ->columnSpan(['default' => 1, 'md' => 2])
                                                    ->weight('semibold')
                                                    ->state(fn (?AdminAuditLog $l): string => (string) ($l?->details['note'] ?? $l?->summary ?? '—')),

                                                TextEntry::make('recorded_by')
                                                    ->label('Staff Member')
                                                    ->state(fn (?AdminAuditLog $l): string => $l ? (($l->admin?->name ?? 'Admin').($l->ip ? ' • '.$l->ip : '')) : '—'),

                                                TextEntry::make('created_at')
                                                    ->label('Recorded')
                                                    ->since(),
                                            ])
                                            ->placeholder('No internal admin notes recorded yet.'),
                                    ]),

                                Section::make('Customer Admin Audit Trail')
                                    ->description('Full event history of administrative interventions and modifications.')
                                    ->icon(Heroicon::OutlinedShieldCheck)
                                    ->columnSpanFull()
                                    ->schema([
                                        RepeatableEntry::make('admin_audit_history')
                                            ->label('')
                                            ->columns(['default' => 1, 'sm' => 2, 'md' => 5])
                                            ->state(fn (User $user) => AdminAuditLog::query()
                                                ->where('subject_type', User::class)
                                                ->where('subject_id', $user->id)
                                                ->with('admin')
                                                ->latest('id')
                                                ->limit(50)
                                                ->get())
                                            ->schema([
                                                TextEntry::make('action')
                                                    ->label('Action')
                                                    ->badge()
                                                    ->color('primary'),

                                                TextEntry::make('summary')
                                                    ->label('Summary')
                                                    ->columnSpan(['default' => 1, 'md' => 2]),

                                                TextEntry::make('operator')
                                                    ->label('Operator')
                                                    ->state(fn (?AdminAuditLog $l): string => $l?->admin?->name ?? 'System / Anonymous'),

                                                TextEntry::make('created_at')
                                                    ->label('Date & Time')
                                                    ->since(),

                                                TextEntry::make('ip')
                                                    ->label('IP Address')
                                                    ->fontFamily('mono'),
                                            ])
                                            ->placeholder('No audit trail entries for this customer.'),
                                    ]),
                            ]),
                    ]),
            ]);
    }

    public static function getPages(): array
    {
        return [
            'index' => ListCustomers::route('/'),
            'view' => ViewCustomer::route('/{record}'),
        ];
    }
}
