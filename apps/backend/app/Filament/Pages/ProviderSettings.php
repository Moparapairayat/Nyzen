<?php

namespace App\Filament\Pages;

use App\Models\ProviderSetting;
use App\Support\AdminAudit;
use BackedEnum;
use Filament\Actions\Action;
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

/** Owner-only provider configuration; existing secrets are never rendered back into the form. */
class ProviderSettings extends Page
{
    protected static string|BackedEnum|null $navigationIcon = Heroicon::OutlinedKey;

    protected static string|UnitEnum|null $navigationGroup = 'Team';

    protected static ?string $navigationLabel = 'Provider settings';

    protected static ?string $title = 'Provider settings';

    protected static ?string $slug = 'provider-settings';

    protected static ?int $navigationSort = 4;

    /** @var array<string, mixed>|null */
    public ?array $data = [];

    /** @var list<string> */
    private const SECRETS = [
        'didit_api_key', 'didit_webhook_secret',
        'strowallet_public_key', 'strowallet_secret_key',
        'resend_api_key',
        'bkash_password', 'bkash_app_key', 'bkash_app_secret',
        'reloadly_client_id', 'reloadly_client_secret',
        'reloadly_giftcards_client_id', 'reloadly_giftcards_client_secret',
    ];

    public static function canAccess(): bool
    {
        return AdminAudit::may('team.manage');
    }

    public function mount(): void
    {
        $settings = ProviderSetting::current();
        $data = $settings->only([
            'didit_enabled', 'didit_environment', 'didit_workflow_id', 'didit_base_url', 'didit_callback_url', 'didit_callback_method', 'didit_language', 'didit_send_notification_emails', 'didit_timeout_seconds',
            'strowallet_enabled', 'strowallet_mode', 'strowallet_card_type', 'strowallet_base_url', 'strowallet_timeout_seconds', 'virtual_card_provider', 'physical_card_provider',
            'resend_enabled', 'resend_from', 'resend_url',
            'bkash_enabled', 'bkash_base_url', 'bkash_username', 'bkash_timeout_seconds',
            'reloadly_enabled', 'reloadly_environment', 'reloadly_auth_url', 'reloadly_base_url', 'reloadly_audience', 'reloadly_timeout_seconds', 'reloadly_sender_country_code', 'reloadly_sender_phone',
            'reloadly_giftcards_enabled', 'reloadly_giftcards_environment', 'reloadly_giftcards_auth_url', 'reloadly_giftcards_base_url', 'reloadly_giftcards_audience', 'reloadly_giftcards_timeout_seconds',
        ]);

        foreach (self::SECRETS as $secret) {
            $data[$secret.'_configured'] = filled($settings->getAttribute($secret));
            $data[$secret] = null;
        }

        $this->form->fill($data);
    }

    public function form(Schema $schema): Schema
    {
        $secret = fn (string $name): array => [
            TextInput::make($name)
                ->label(ucwords(str_replace('_', ' ', $name)))
                ->password()
                ->revealable()
                ->helperText(fn (callable $get): string => $get($name.'_configured') ? 'Configured. Leave blank to keep it unchanged.' : 'Not configured.'),
        ];

        return $schema->statePath('data')->components([
            Section::make('Didit / KYC')->columns(2)->schema([
                Toggle::make('didit_enabled')->label('Enabled'),
                Select::make('didit_environment')->options(['live' => 'Live', 'sandbox' => 'Sandbox'])->required(),
                ...$secret('didit_api_key'),
                ...$secret('didit_webhook_secret'),
                TextInput::make('didit_workflow_id')->label('Workflow ID'),
                TextInput::make('didit_base_url')->url()->required(),
                TextInput::make('didit_callback_url')->url(),
                TextInput::make('didit_callback_method'),
                TextInput::make('didit_language'),
                Toggle::make('didit_send_notification_emails')->label('Send provider emails'),
                TextInput::make('didit_timeout_seconds')->numeric()->minValue(5)->maxValue(120),
            ]),
            Section::make('ZiiroPay / Virtual cards & Crypto')->columns(2)->schema([
                Toggle::make('strowallet_enabled')->label('Enabled'),
                Select::make('strowallet_mode')->options(['live' => 'Live', 'sandbox' => 'Sandbox'])->required(),
                ...$secret('strowallet_public_key'),
                ...$secret('strowallet_secret_key'),
                TextInput::make('virtual_card_provider'),
                TextInput::make('physical_card_provider'),
                TextInput::make('strowallet_card_type'),
                TextInput::make('strowallet_base_url')->url(),
                TextInput::make('strowallet_timeout_seconds')->numeric()->minValue(5)->maxValue(120),
            ]),
            Section::make('Resend email')->columns(2)->schema([
                Toggle::make('resend_enabled')->label('Enabled'),
                ...$secret('resend_api_key'),
                TextInput::make('resend_from')->email(),
                TextInput::make('resend_url')->url(),
            ]),
            Section::make('bKash')->columns(2)->schema([
                Toggle::make('bkash_enabled')->label('Enabled'),
                TextInput::make('bkash_base_url')->url(),
                TextInput::make('bkash_username'),
                ...$secret('bkash_password'),
                ...$secret('bkash_app_key'),
                ...$secret('bkash_app_secret'),
                TextInput::make('bkash_timeout_seconds')->numeric()->minValue(5)->maxValue(120),
            ]),
            Section::make('Reloadly')->columns(2)->schema([
                Toggle::make('reloadly_enabled')->label('Enabled'),
                Select::make('reloadly_environment')->options(['live' => 'Live', 'sandbox' => 'Sandbox'])->required(),
                ...$secret('reloadly_client_id'),
                ...$secret('reloadly_client_secret'),
                TextInput::make('reloadly_auth_url')->url(),
                TextInput::make('reloadly_base_url')->url(),
                TextInput::make('reloadly_audience')->url(),
                TextInput::make('reloadly_sender_country_code'),
                TextInput::make('reloadly_sender_phone'),
                TextInput::make('reloadly_timeout_seconds')->numeric()->minValue(5)->maxValue(120),
                Toggle::make('reloadly_giftcards_enabled')->label('Gift cards enabled'),
                Select::make('reloadly_giftcards_environment')->options(['live' => 'Live', 'sandbox' => 'Sandbox'])->required(),
                ...$secret('reloadly_giftcards_client_id'),
                ...$secret('reloadly_giftcards_client_secret'),
                TextInput::make('reloadly_giftcards_auth_url')->url(),
                TextInput::make('reloadly_giftcards_base_url')->url(),
                TextInput::make('reloadly_giftcards_audience')->url(),
                TextInput::make('reloadly_giftcards_timeout_seconds')->numeric()->minValue(5)->maxValue(120),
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
                        Action::make('save')->label('Save provider settings')->submit('save')->keyBindings(['mod+s']),
                    ])->sticky(),
                ]),
        ]);
    }

    public function save(): void
    {
        $data = $this->form->getState();
        $settings = ProviderSetting::current();
        $changes = [];
        $updates = [];

        foreach ($data as $key => $value) {
            if (str_ends_with($key, '_configured')) {
                continue;
            }
            if (in_array($key, self::SECRETS, true) && blank($value)) {
                continue;
            }
            if ($settings->getAttribute($key) != $value) {
                $changes[] = $key;
            }
            $updates[$key] = $value;
        }

        if ($updates === []) {
            Notification::make()->title('Nothing changed.')->send();

            return;
        }

        $settings->fill($updates)->save();
        AdminAudit::record('provider.settings', 'Updated provider settings', null, ['fields' => $changes]);
        Notification::make()->title('Provider settings saved securely')->success()->send();
        $this->mount();
    }
}
