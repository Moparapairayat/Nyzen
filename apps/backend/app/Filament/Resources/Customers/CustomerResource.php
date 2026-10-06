<?php

namespace App\Filament\Resources\Customers;

use App\Filament\Concerns\GuardedByAbility;
use App\Filament\Resources\Customers\Pages\ListCustomers;
use App\Filament\Resources\Customers\Pages\ViewCustomer;
use App\Models\KycSubmission;
use App\Models\Transaction;
use App\Models\User;
use App\Models\VirtualCard;
use App\Models\Wallet;
use App\Services\WalletFlowService;
use BackedEnum;
use Filament\Actions\ViewAction;
use Filament\Infolists\Components\RepeatableEntry;
use Filament\Infolists\Components\TextEntry;
use Filament\Resources\Resource;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use Filament\Tables\Columns\TextColumn;
use Filament\Tables\Filters\SelectFilter;
use Filament\Tables\Table;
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
        return $schema->components([
            Section::make('Profile')->columns(3)->schema([
                TextEntry::make('name'),
                TextEntry::make('username')->prefix('@'),
                TextEntry::make('account_status')->label('Account')->badge()
                    ->color(fn (?string $state): string => $state === 'active' ? 'success' : 'danger'),
                TextEntry::make('email')->copyable(),
                TextEntry::make('phone')->copyable(),
                TextEntry::make('wallet_id')->label('Wallet ID')->copyable(),
                TextEntry::make('country_code')->label('Country'),
                TextEntry::make('date_of_birth')->label('Born')->date(),
                TextEntry::make('address')->state(fn (User $user): string => trim(implode(', ', array_filter([$user->address, $user->city, $user->state, $user->zip])))),
                TextEntry::make('created_at')->label('Joined')->dateTime(),
                TextEntry::make('last_login_at')->label('Last sign-in')->since()->placeholder('Never'),
                TextEntry::make('account_closure_reason')->label('Why it was closed or suspended')->placeholder('-'),
            ]),
            Section::make('Identity')->columns(3)->schema([
                TextEntry::make('kyc_status')->label('Status')->badge()
                    ->state(fn (User $user): string => KycSubmission::effectiveStatusForUser((int) $user->id)),
                TextEntry::make('kyc_provider')->label('Checked by')
                    ->state(fn (User $user): string => (string) (KycSubmission::effectiveForUser((int) $user->id)?->provider ?? '-')),
                TextEntry::make('kyc_reviewed')->label('Decided')
                    ->state(fn (User $user): ?string => KycSubmission::effectiveForUser((int) $user->id)?->reviewed_at?->toDayDateTimeString())
                    ->placeholder('-'),
            ]),
            Section::make('Balances')->schema([
                RepeatableEntry::make('wallets')->label('')->columns(3)->schema([
                    TextEntry::make('currency'),
                    TextEntry::make('balance_shown')->label('Balance')
                        ->state(fn (Wallet $wallet): string => number_format(
                            app(WalletFlowService::class)->displayBalance($wallet, (string) $wallet->currency),
                            2,
                        )),
                    TextEntry::make('status')->badge(),
                ]),
            ]),
            Section::make('Cards')->collapsed()->schema([
                RepeatableEntry::make('virtualCards')->label('')->columns(5)->schema([
                    TextEntry::make('name'),
                    TextEntry::make('last4')->label('Card')->prefix('•••• '),
                    TextEntry::make('kind')->label('Kind')->state(fn (VirtualCard $card): string => $card->kind === 'one_time' ? 'One-time' : 'Reloadable'),
                    TextEntry::make('status')->badge(),
                    TextEntry::make('balance')->state(fn (VirtualCard $card): string => number_format((float) $card->balance, 2).' '.$card->currency),
                ])->placeholder('No cards'),
            ]),
            Section::make('Latest transactions')->schema([
                RepeatableEntry::make('latest_transactions')->label('')->columns(5)
                    ->state(fn (User $user) => Transaction::query()->where('user_id', $user->id)->latest('id')->limit(15)->get())
                    ->schema([
                        TextEntry::make('tx_ref')->label('Reference')->copyable(),
                        TextEntry::make('type'),
                        TextEntry::make('amount')->state(fn (Transaction $tx): string => ($tx->direction === 'credit' ? '+' : '−').number_format(abs((float) $tx->amount), 2).' '.$tx->currency),
                        TextEntry::make('status')->badge(),
                        TextEntry::make('created_at')->label('When')->since(),
                    ])->placeholder('No transactions'),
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
