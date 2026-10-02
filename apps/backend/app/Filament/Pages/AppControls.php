<?php

namespace App\Filament\Pages;

use App\Models\AppModuleSetting;
use App\Models\HomeScreenSetting;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
use Filament\Forms\Components\ColorPicker;
use Filament\Forms\Components\Repeater;
use Filament\Forms\Components\Select;
use Filament\Forms\Components\TextInput;
use Filament\Forms\Components\Toggle;
use Filament\Notifications\Notification;
use Filament\Pages\Page;
use Filament\Schemas\Components\Actions;
use Filament\Schemas\Components\EmbeddedSchema;
use Filament\Schemas\Components\Form;
use Filament\Schemas\Components\Section;
use Filament\Schemas\Schema;
use Filament\Support\Icons\Heroicon;
use UnitEnum;

/**
 * What the app offers, changed without an app update: switch whole parts on or off (or put the
 * app in maintenance), and set each home service live, coming soon, new, or hidden, in order.
 * Owner only; every save is written down.
 */
class AppControls extends Page
{
    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedAdjustmentsHorizontal;

    protected static string|UnitEnum|null $navigationGroup = 'App';

    protected static ?string $navigationLabel = 'Services & switches';

    protected static ?string $title = 'Services & switches';

    protected static ?string $slug = 'app-controls';

    protected static ?int $navigationSort = 1;

    /** @var array<string, mixed>|null */
    public ?array $data = [];

    /** The money parts of the app that can be switched off, as the server enforces them. */
    private const MODULES = [
        'wallet_enabled' => ['Wallet', 'Balances and adding money'],
        'transfer_enabled' => ['Send money', 'NyZen to NyZen'],
        'payment_enabled' => ['Payments', 'Paying merchants and links'],
        'request_money_enabled' => ['Request money', ''],
        'bank_transfer_enabled' => ['Bank transfer', ''],
        'bill_pay_enabled' => ['Bill pay', 'Bills and education fees'],
        'airtime_enabled' => ['Airtime', 'Mobile top-ups'],
        'benefits_enabled' => ['Coupons & rewards', ''],
    ];

    private const SCREENS = [
        'AddMoneyScreen' => 'Add money', 'SendMoneyScreen' => 'Send money', 'PaymentScreen' => 'Payment', 'RequestMoneyScreen' => 'Request',
        'VirtualCardsScreen' => 'Cards', 'AirtimeRechargeScreen' => 'Airtime', 'BankAccountOpeningScreen' => 'Bank account', 'BankTransferScreen' => 'Bank transfer',
        'BillPayScreen' => 'Bill pay', 'EducationFeeScreen' => 'Education fee', 'MfsScreen' => 'Mobile wallet (MFS)', 'LoanScreen' => 'Loan',
        'InvestmentScreen' => 'Investment', 'MicroFinanceScreen' => 'Microfinance', 'SavingsScreen' => 'Savings', 'DonationScreen' => 'Donation',
        'GiftScreen' => 'Gift card', 'CouponsScreen' => 'Coupons', 'RewardsScreen' => 'Rewards', 'PaymentLinksScreen' => 'Payment links',
        'ConvertScreen' => 'Convert', 'MyQrCodeScreen' => 'My QR', 'StatementScreen' => 'Statement',
    ];

    private const STATES = ['live' => 'Live', 'soon' => 'Coming soon', 'new' => 'New', 'hidden' => 'Hidden'];

    public static function canAccess(): bool
    {
        return AdminAudit::may('app.manage');
    }

    public function mount(): void
    {
        $modules = AppModuleSetting::current();
        $home = HomeScreenSetting::current();
        $items = fn (mixed $rows): array => collect(is_array($rows) ? $rows : [])->filter(fn ($row) => is_array($row))->map(fn (array $row): array => [
            'label' => (string) ($row['label'] ?? ''),
            'screen' => (string) ($row['screen'] ?? ''),
            'icon' => (string) ($row['icon'] ?? ''),
            'color' => (string) ($row['color'] ?? '#6A38C2'),
            'state' => array_key_exists('is_active', $row) && ! $row['is_active'] ? 'hidden' : (string) ($row['state'] ?? 'live'),
        ])->values()->all();

        $this->form->fill([
            'maintenance_mode' => (bool) $modules->maintenance_mode,
            ...collect(self::MODULES)->mapWithKeys(fn ($label, string $key): array => [$key => (bool) $modules->{$key}])->all(),
            'quick_actions' => $items($home->quick_actions),
            'services' => $items($home->services),
            'feature_tiles' => $items($home->feature_tiles),
        ]);
    }

    public function form(Schema $schema): Schema
    {
        $item = fn (bool $withColor): array => array_values(array_filter([
            TextInput::make('label')->required()->maxLength(40),
            Select::make('screen')->options(self::SCREENS)->searchable()->required(),
            TextInput::make('icon')->label('Icon (Ionicons name)')->maxLength(60)->placeholder('card-outline'),
            $withColor ? ColorPicker::make('color') : null,
            Select::make('state')->options(self::STATES)->default('live')->required()->selectablePlaceholder(false),
        ]));

        return $schema
            ->statePath('data')
            ->components([
                Section::make('Switches')
                    ->description('Off means the app and the server both refuse it, for everyone, at once.')
                    ->columns(3)
                    ->schema([
                        Toggle::make('maintenance_mode')->label('Maintenance mode')
                            ->helperText('Everyone sees a "back soon" screen; nothing can be done in the app.')
                            ->onColor('danger')
                            ->columnSpanFull(),
                        ...collect(self::MODULES)->map(fn (array $label, string $key) => Toggle::make($key)->label($label[0])->helperText($label[1] ?: null))->values()->all(),
                    ]),
                Section::make('Home: quick actions')->description('The row under the balance.')->collapsible()->schema([
                    Repeater::make('quick_actions')->label('')->schema($item(false))->columns(4)->reorderable()->addActionLabel('Add a quick action')
                        ->itemLabel(fn (array $state): string => trim(($state['label'] ?? '').' · '.(self::STATES[$state['state'] ?? 'live'] ?? ''))),
                ]),
                Section::make('Home: services')->description('Drag to reorder. "Coming soon" shows the tile but doesn’t open it.')->collapsible()->schema([
                    Repeater::make('services')->label('')->schema($item(true))->columns(5)->reorderable()->addActionLabel('Add a service')
                        ->itemLabel(fn (array $state): string => trim(($state['label'] ?? '').' · '.(self::STATES[$state['state'] ?? 'live'] ?? ''))),
                ]),
                Section::make('Home: feature tiles')->collapsible()->collapsed()->schema([
                    Repeater::make('feature_tiles')->label('')->schema($item(true))->columns(5)->reorderable()->addActionLabel('Add a tile')
                        ->itemLabel(fn (array $state): string => trim(($state['label'] ?? '').' · '.(self::STATES[$state['state'] ?? 'live'] ?? ''))),
                ]),
            ]);
    }

    public function content(Schema $schema): Schema
    {
        return $schema->components([
            Form::make([EmbeddedSchema::make('form')])
                ->id('form')
                ->livewireSubmitHandler('save')
                ->footer([
                    Actions::make([
                        Action::make('save')->label('Save changes')->submit('save')->keyBindings(['mod+s']),
                    ])->sticky(),
                ]),
        ]);
    }

    public function save(): void
    {
        $data = $this->form->getState();
        $toRows = fn (array $rows): array => array_values(array_map(fn (array $row): array => array_filter([
            'label' => trim((string) ($row['label'] ?? '')),
            'screen' => (string) ($row['screen'] ?? ''),
            'icon' => trim((string) ($row['icon'] ?? '')) ?: 'grid-outline',
            'color' => $row['color'] ?? null,
            'state' => ($row['state'] ?? 'live') === 'hidden' ? 'live' : (string) ($row['state'] ?? 'live'),
            'is_active' => ($row['state'] ?? 'live') !== 'hidden',
        ], fn ($value) => $value !== null), $rows));

        $modules = AppModuleSetting::current();
        $before = $modules->only(['maintenance_mode', ...array_keys(self::MODULES)]);
        $modules->update(['maintenance_mode' => (bool) ($data['maintenance_mode'] ?? false)]
            + collect(self::MODULES)->mapWithKeys(fn ($label, string $key): array => [$key => (bool) ($data[$key] ?? false)])->all());

        HomeScreenSetting::current()->update([
            'quick_actions' => $toRows($data['quick_actions'] ?? []),
            'services' => $toRows($data['services'] ?? []),
            'feature_tiles' => $toRows($data['feature_tiles'] ?? []),
        ]);

        $after = $modules->fresh()?->only(['maintenance_mode', ...array_keys(self::MODULES)]) ?? [];
        AdminAudit::record('app.controls', 'Changed the app’s services and switches', null, [
            'switches_changed' => array_keys(array_diff_assoc(array_map('intval', $after), array_map('intval', $before))),
        ]);
        Notification::make()->title('Saved. The app picks it up on its next refresh.')->success()->send();
    }
}
