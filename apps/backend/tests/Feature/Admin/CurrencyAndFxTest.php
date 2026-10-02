<?php

use App\Filament\Pages\FeesAndLimits;
use App\Filament\Resources\Currencies\Pages\CreateCurrency;
use App\Filament\Resources\Currencies\Pages\EditCurrency;
use App\Filament\Resources\Currencies\Pages\ListCurrencies;
use App\Filament\Widgets\FxRatesOverviewWidget;
use App\Models\Admin;
use App\Models\AdminAuditLog;
use App\Models\Currency;
use App\Services\WalletCurrencyService;
use App\Support\AdjustableSettings;
use Livewire\Livewire;

uses(Illuminate\Foundation\Testing\RefreshDatabase::class);

function currencyAdmin(string $role): Admin
{
    $admin = Admin::query()->create([
        'name' => ucfirst($role),
        'email' => $role.'@nyzen.test',
        'password' => 'a-long-password-123',
        'role' => $role,
        'is_active' => true,
    ]);
    $admin->saveAppAuthenticationSecret('JBSWY3DPEHPK3PXP');

    return $admin;
}

test('owner can view currencies list and see live mid-rates', function () {
    $owner = currencyAdmin(Admin::OWNER);

    Livewire::actingAs($owner, 'admin')
        ->test(ListCurrencies::class)
        ->assertSuccessful()
        ->assertCanSeeTableRecords(Currency::all());
});

test('fx overview widget renders cleanly for owner', function () {
    $owner = currencyAdmin(Admin::OWNER);

    Livewire::actingAs($owner, 'admin')
        ->test(FxRatesOverviewWidget::class)
        ->assertSuccessful();
});

test('owner can add a new currency to the catalog', function () {
    $owner = currencyAdmin(Admin::OWNER);

    Livewire::actingAs($owner, 'admin')
        ->test(CreateCurrency::class)
        ->fillForm([
            'code' => 'CAD',
            'name' => 'Canadian Dollar',
            'symbol' => 'C$',
            'exponent' => 2,
            'is_active' => true,
            'wallet_enabled' => true,
            'sort_order' => 6,
        ])
        ->call('create')
        ->assertHasNoFormErrors();

    $cad = Currency::find('CAD');
    expect($cad)->not->toBeNull()
        ->and($cad->symbol)->toBe('C$')
        ->and(AdminAuditLog::query()->where('action', 'currency.add')->exists())->toBeTrue();
});

test('owner can edit an existing currency properties', function () {
    $owner = currencyAdmin(Admin::OWNER);
    $bdt = Currency::find('BDT');

    Livewire::actingAs($owner, 'admin')
        ->test(EditCurrency::class, ['record' => $bdt->getKey()])
        ->fillForm([
            'name' => 'Bangladeshi Taka (Updated)',
        ])
        ->call('save')
        ->assertHasNoFormErrors();

    expect($bdt->fresh()->name)->toBe('Bangladeshi Taka (Updated)')
        ->and(AdminAuditLog::query()->where('action', 'currency.edit')->exists())->toBeTrue();
});

test('owner can adjust fx spread and rate overrides in fees and limits', function () {
    $owner = currencyAdmin(Admin::OWNER);

    Livewire::actingAs($owner, 'admin')
        ->test(FeesAndLimits::class)
        ->fillForm([
            'fx__spread_percent' => 1.75,
            'fx__manual_mode' => true,
            'fx__rates__bdt' => 125.50,
        ])
        ->call('save')
        ->assertHasNoFormErrors();

    // Verify config is updated via AdjustableSettings
    expect(config('fx.spread_percent'))->toBe(1.75)
        ->and(config('fx.manual_mode'))->toBeTrue()
        ->and(config('fx.rates.bdt'))->toBe(125.50);

    // Verify WalletCurrencyService uses manual BDT rate override
    $service = app(WalletCurrencyService::class);
    $rate = $service->rate('USD', 'BDT');
    expect($rate)->toBe(125.50);

    // Reset settings cache
    AdjustableSettings::forget();
});

test('support role cannot create or edit currencies', function () {
    $support = currencyAdmin(Admin::SUPPORT);

    Livewire::actingAs($support, 'admin')
        ->test(ListCurrencies::class)
        ->assertForbidden();
});
