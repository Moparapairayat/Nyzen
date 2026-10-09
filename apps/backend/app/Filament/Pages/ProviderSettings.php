<?php

namespace App\Filament\Pages;

use App\Models\ProviderSetting;
use App\Support\AdminAudit;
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
use UnitEnum;

/**
 * Configure external providers and sensitive API keys.
 *
 * Each secret field shows whether it is already set without exposing the
 * secret value. Leaving a secret field empty preserves the existing value.
 */
class ProviderSettings extends Page
{
    protected static string $routePath = 'settings/providers';

    protected static ?string $title = 'Provider Settings';

    protected static ?string $navigationLabel = 'Provider Settings';

    protected static string|UnitEnum|null $navigationGroup = 'Settings';

    protected static ?int $navigationSort = 1;

    /** @var array<string, mixed> */
    public array $data = [];

    /** @var list<string> */
    private const SECRETS = [
        'didit_api_key', 'didit_webhook_secret',
        'strowallet_public_key', 'strowallet_secret_key',
        'currencyapi_api_key', 'currencylayer_api_key',
        'resend_api_key',
        'bkash_password', 'bkash_app_key', 'bkash_app_secret',
        'reloadly_client_id', 'reloadly_client_secret',
        'reloadly_giftcards_client_id', 'reloadly_giftcards_client_secret',
        'onesignal_api_key',
        'whatsapp_gateway_token',
        'trongrid_api_key',
        'maxmind_license_key',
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
            'currency_provider', 'currencyapi_base_url', 'currencylayer_base_url', 'currency_cache_minutes', 'fx_manual_mode', 'fx_rate_bdt', 'fx_spread_percent',
            'resend_enabled', 'resend_from', 'resend_url',
            'bkash_enabled', 'bkash_base_url', 'bkash_username', 'bkash_timeout_seconds',
            'reloadly_enabled', 'reloadly_environment', 'reloadly_auth_url', 'reloadly_base_url', 'reloadly_audience', 'reloadly_timeout_seconds', 'reloadly_sender_country_code', 'reloadly_sender_phone',
            'reloadly_giftcards_enabled', 'reloadly_giftcards_environment', 'reloadly_giftcards_auth_url', 'reloadly_giftcards_base_url', 'reloadly_giftcards_audience', 'reloadly_giftcards_timeout_seconds',
            'onesignal_enabled', 'onesignal_app_id', 'onesignal_base_url',
            'whatsapp_enabled', 'whatsapp_gateway_url', 'whatsapp_require_otp', 'whatsapp_daily_cap',
            'trongrid_api_url', 'tron_usdt_contract',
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
            Section::make('Currency & Exchange Rates (FX)')->columns(2)->schema([
                Select::make('currency_provider')->options([
                    'currencyapi' => 'CurrencyAPI (api.currencyapi.com)',
                    'currencylayer' => 'CurrencyLayer (api.currencylayer.com)',
                    'open_exchange_rates' => 'Open Exchange Rates (Free fallback / No Key)',
                ])->required()->label('Primary Rates Provider'),
                TextInput::make('currency_cache_minutes')->numeric()->minValue(5)->maxValue(1440)->label('Cache TTL (Minutes)'),
                ...$secret('currencyapi_api_key'),
                TextInput::make('currencyapi_base_url')->url()->label('CurrencyAPI Base URL'),
                ...$secret('currencylayer_api_key'),
                TextInput::make('currencylayer_base_url')->url()->label('CurrencyLayer Base URL'),
                TextInput::make('fx_spread_percent')->numeric()->minValue(0)->maxValue(10)->step(0.01)->label('FX Spread % (NyZen Margin)'),
                Toggle::make('fx_manual_mode')->label('Manual Mode (Lock Custom Rates)'),
                TextInput::make('fx_rate_bdt')->numeric()->minValue(1)->step(0.0001)->label('Manual BDT Rate (1 USD = BDT)'),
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
            Section::make('OneSignal / Push Notifications')->columns(2)->schema([
                Toggle::make('onesignal_enabled')->label('Push Notifications Enabled'),
                TextInput::make('onesignal_app_id')->label('OneSignal App ID'),
                ...$secret('onesignal_api_key'),
                TextInput::make('onesignal_base_url')->url()->label('OneSignal API Base URL'),
            ]),
            Section::make('WhatsApp OTP Gateway')->columns(2)->schema([
                Toggle::make('whatsapp_enabled')->label('WhatsApp Service Enabled'),
                Toggle::make('whatsapp_require_otp')->label('Require Mobile OTP on Registration'),
                TextInput::make('whatsapp_gateway_url')->url()->label('Gateway URL (Node Baileys)'),
                ...$secret('whatsapp_gateway_token'),
                TextInput::make('whatsapp_daily_cap')->numeric()->minValue(1)->maxValue(5000)->label('Global Daily OTP Cap'),
            ]),
            Section::make('TRON Blockchain / TronGrid (Crypto USDT)')->columns(2)->schema([
                ...$secret('trongrid_api_key'),
                TextInput::make('trongrid_api_url')->url()->label('TronGrid API URL'),
                TextInput::make('tron_usdt_contract')->label('TRC20 USDT Contract Address'),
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
            Section::make('Reloadly / Airtime & Gift Cards')->columns(2)->schema([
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
            Section::make('Resend Email')->columns(2)->schema([
                Toggle::make('resend_enabled')->label('Enabled'),
                ...$secret('resend_api_key'),
                TextInput::make('resend_from')->email(),
                TextInput::make('resend_url')->url(),
            ]),
            Section::make('MaxMind / GeoIP')->columns(2)->schema([
                ...$secret('maxmind_license_key'),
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
