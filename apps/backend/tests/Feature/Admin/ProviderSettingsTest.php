<?php

use App\Filament\Pages\ProviderSettings;
use App\Models\Admin;
use App\Models\ProviderSetting;
use App\Services\CurrencyApiService;
use App\Services\OneSignalService;
use App\Services\UsdtDepositService;
use App\Services\WhatsAppGateway;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Livewire\Livewire;

uses(RefreshDatabase::class);

test('owner can configure currency layer, onesignal, whatsapp, trongrid and maxmind in provider settings', function () {
    $owner = Admin::query()->create([
        'name' => 'Owner',
        'email' => 'owner@nyzen.test',
        'password' => 'a-long-password-123',
        'role' => Admin::OWNER,
        'is_active' => true,
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ProviderSettings::class)
        ->fillForm([
            'currency_provider' => 'currencylayer',
            'currencylayer_api_key' => 'cl_test_secret_key_12345',
            'currencylayer_base_url' => 'https://api.currencylayer.com',
            'currency_cache_minutes' => 45,
            'fx_manual_mode' => true,
            'fx_rate_bdt' => 126.25,
            'fx_spread_percent' => 1.50,
            'onesignal_enabled' => true,
            'onesignal_app_id' => 'os-app-id-789',
            'onesignal_api_key' => 'os_api_key_secret_abc',
            'whatsapp_enabled' => true,
            'whatsapp_gateway_url' => 'http://wa-custom.test:3001',
            'whatsapp_gateway_token' => str_repeat('w', 36),
            'whatsapp_require_otp' => true,
            'whatsapp_daily_cap' => 750,
            'trongrid_api_key' => 'tron_key_secret_xyz',
            'trongrid_api_url' => 'https://api.trongrid.io',
            'tron_usdt_contract' => 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
            'maxmind_license_key' => 'maxmind_license_123',
        ])
        ->call('save')
        ->assertHasNoFormErrors();

    $setting = ProviderSetting::current();
    expect($setting->currency_provider)->toBe('currencylayer')
        ->and($setting->currencylayer_api_key)->toBe('cl_test_secret_key_12345')
        ->and($setting->currencylayer_base_url)->toBe('https://api.currencylayer.com')
        ->and($setting->currency_cache_minutes)->toBe(45)
        ->and((bool) $setting->fx_manual_mode)->toBeTrue()
        ->and((float) $setting->fx_rate_bdt)->toBe(126.25)
        ->and($setting->onesignal_app_id)->toBe('os-app-id-789')
        ->and($setting->onesignal_api_key)->toBe('os_api_key_secret_abc')
        ->and($setting->whatsapp_gateway_url)->toBe('http://wa-custom.test:3001')
        ->and($setting->whatsapp_gateway_token)->toBe(str_repeat('w', 36))
        ->and($setting->whatsapp_daily_cap)->toBe(750)
        ->and($setting->trongrid_api_key)->toBe('tron_key_secret_xyz')
        ->and($setting->maxmind_license_key)->toBe('maxmind_license_123');

    // Verify services pick up the newly saved settings
    $currencyApi = app(CurrencyApiService::class);
    expect($currencyApi->provider())->toBe('currencylayer');

    $oneSignal = app(OneSignalService::class);
    expect($oneSignal->appId())->toBe('os-app-id-789')
        ->and($oneSignal->apiKey())->toBe('os_api_key_secret_abc')
        ->and($oneSignal->isConfigured())->toBeTrue();

    $wa = app(WhatsAppGateway::class);
    expect($wa->gatewayUrl())->toBe('http://wa-custom.test:3001')
        ->and($wa->gatewayToken())->toBe(str_repeat('w', 36))
        ->and($wa->configured())->toBeTrue()
        ->and(WhatsAppGateway::dailyCap())->toBe(750);
});

