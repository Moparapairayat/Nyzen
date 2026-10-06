<?php

use App\Filament\Pages\AppControls;
use App\Filament\Resources\AirtimeTopups\Pages\ListAirtimeTopups;
use App\Filament\Resources\Cards\Pages\ListCards;
use App\Filament\Resources\PaymentLinks\Pages\ListPaymentLinks;
use App\Filament\Resources\RequestMoneys\Pages\ListRequestMoneys;
use App\Filament\Resources\ServiceCatalogs\Pages\CreateServiceCatalog;
use App\Filament\Resources\ServiceCatalogs\Pages\ListServiceCatalogs;
use App\Filament\Resources\UsdtDepositAddresses\Pages\CreateUsdtDepositAddress;
use App\Filament\Resources\UsdtDepositAddresses\Pages\ListUsdtDepositAddresses;
use App\Filament\Resources\UsernameReservations\Pages\CreateUsernameReservation;
use App\Filament\Resources\UsernameReservations\Pages\ListUsernameReservations;
use App\Filament\Resources\Wallets\Pages\ListWallets;
use App\Models\Admin;
use App\Models\AdminAuditLog;
use App\Models\AirtimeTopup;
use App\Models\PaymentLink;
use App\Models\RegistrationSuccessSetting;
use App\Models\RequestMoney;
use App\Models\ServiceCatalogItem;
use App\Models\TransactionPinPolicy;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Models\UsernamePolicy;
use App\Models\UsernameReservation;
use App\Models\VirtualCard;
use App\Models\Wallet;
use App\Services\StrowalletVirtualCardService;
use App\Services\WalletFlowService;
use Filament\Actions\Testing\TestAction;
use Livewire\Livewire;

uses(Illuminate\Foundation\Testing\RefreshDatabase::class);

function manageAdmin(string $role = Admin::OWNER): Admin
{
    $admin = Admin::query()->create([
        'name' => 'Manager '.ucfirst($role),
        'email' => $role.'_'.uniqid().'@nyzen.test',
        'password' => 'a-long-password-123',
        'role' => $role,
        'is_active' => true,
    ]);
    $admin->saveAppAuthenticationSecret('JBSWY3DPEHPK3PXP');

    return $admin;
}

test('owner can manage service catalog items (create and view)', function () {
    $owner = manageAdmin(Admin::OWNER);

    Livewire::actingAs($owner, 'admin')
        ->test(CreateServiceCatalog::class)
        ->fillForm([
            'module' => 'banking',
            'category' => 'bank',
            'code' => 'SCB',
            'title' => 'Standard Chartered Bank',
            'subtitle' => 'Global Bank Partner',
            'sort_order' => 10,
            'is_active' => true,
        ])
        ->call('create')
        ->assertHasNoFormErrors();

    $item = ServiceCatalogItem::query()->where('code', 'SCB')->first();
    expect($item)->not->toBeNull()
        ->and($item->title)->toBe('Standard Chartered Bank')
        ->and(AdminAuditLog::query()->where('action', 'service_catalog.create')->exists())->toBeTrue();

    Livewire::actingAs($owner, 'admin')
        ->test(ListServiceCatalogs::class)
        ->assertSuccessful()
        ->searchTable('Standard Chartered')
        ->assertCanSeeTableRecords([$item]);
});

test('money queue admin can manage USDT deposit addresses (create, retire, reactivate)', function () {
    $owner = manageAdmin(Admin::OWNER);
    $user = User::factory()->create();

    Livewire::actingAs($owner, 'admin')
        ->test(CreateUsdtDepositAddress::class)
        ->fillForm([
            'user_id' => $user->id,
            'address' => 'TRC20-TEST-ADDR-777',
            'network' => 'TRC20',
            'provider' => 'manual',
            'mode' => 'live',
        ])
        ->call('create')
        ->assertHasNoFormErrors();

    $addr = UsdtDepositAddress::query()->where('address', 'TRC20-TEST-ADDR-777')->first();
    expect($addr)->not->toBeNull()
        ->and($addr->retired_at)->toBeNull();

    // Retire address
    Livewire::actingAs($owner, 'admin')
        ->test(ListUsdtDepositAddresses::class)
        ->assertSuccessful()
        ->callAction(TestAction::make('retire')->table($addr));

    expect($addr->fresh()->retired_at)->not->toBeNull()
        ->and(AdminAuditLog::query()->where('action', 'usdt_address.retire')->exists())->toBeTrue();

    // Reactivate address
    Livewire::actingAs($owner, 'admin')
        ->test(ListUsdtDepositAddresses::class)
        ->callAction(TestAction::make('activate')->table($addr));

    expect($addr->fresh()->retired_at)->toBeNull()
        ->and(AdminAuditLog::query()->where('action', 'usdt_address.activate')->exists())->toBeTrue();
});

test('operations and owner can view customer wallets, freeze/unfreeze, and adjust balance', function () {
    $owner = manageAdmin(Admin::OWNER);
    $user = User::factory()->create([
        'name' => 'Kamal Hossain',
        'email' => 'kamal@example.com',
    ]);

    $wallet = app(WalletFlowService::class)->walletFor($user, 'USD');

    // List and view wallet
    Livewire::actingAs($owner, 'admin')
        ->test(ListWallets::class)
        ->assertSuccessful()
        ->assertCanSeeTableRecords([$wallet]);

    // Freeze wallet
    Livewire::actingAs($owner, 'admin')
        ->test(ListWallets::class)
        ->callAction(TestAction::make('freeze')->table($wallet));

    expect($wallet->fresh()->status)->toBe('frozen')
        ->and(AdminAuditLog::query()->where('action', 'wallet.freeze')->exists())->toBeTrue();

    // Unfreeze wallet
    Livewire::actingAs($owner, 'admin')
        ->test(ListWallets::class)
        ->callAction(TestAction::make('unfreeze')->table($wallet));

    expect($wallet->fresh()->status)->toBe('active')
        ->and(AdminAuditLog::query()->where('action', 'wallet.unfreeze')->exists())->toBeTrue();

    // Direct adjust balance action on wallet
    Livewire::actingAs($owner, 'admin')
        ->test(ListWallets::class)
        ->callAction(TestAction::make('adjustBalance')->table($wallet), [
            'direction' => 'credit',
            'amount' => 200.00,
            'reason' => 'Direct liquidity deposit for merchant testing',
        ]);

    expect((float) $wallet->fresh()->balance)->toBe(200.00)
        ->and(AdminAuditLog::query()->where('action', 'wallet.balance_adjustment')->exists())->toBeTrue();
});

test('owner can manage reserved usernames', function () {
    $owner = manageAdmin(Admin::OWNER);

    Livewire::actingAs($owner, 'admin')
        ->test(CreateUsernameReservation::class)
        ->fillForm([
            'username' => 'vip_official',
            'reason' => 'Executive Reserved Handle',
            'is_active' => true,
        ])
        ->call('create')
        ->assertHasNoFormErrors();

    $res = UsernameReservation::query()->where('username', 'vip_official')->first();
    expect($res)->not->toBeNull()
        ->and($res->is_active)->toBeTrue()
        ->and(AdminAuditLog::query()->where('action', 'username_reservation.create')->exists())->toBeTrue();

    Livewire::actingAs($owner, 'admin')
        ->test(ListUsernameReservations::class)
        ->assertSuccessful()
        ->assertCanSeeTableRecords([$res]);
});

test('airtime top-up can be cancelled and refunded to customer wallet', function () {
    $owner = manageAdmin(Admin::OWNER);
    $user = User::factory()->create();

    $wallet = app(WalletFlowService::class)->walletFor($user, 'USD');

    $topup = AirtimeTopup::query()->create([
        'user_id' => $user->id,
        'wallet_id' => $wallet->id,
        'reference' => 'AT-FAIL-REFUND-01',
        'status' => 'failed',
        'recipient_mobile' => '+8801900000000',
        'operator_name' => 'Banglalink',
        'source_currency' => 'USD',
        'source_amount' => 15.00,
        'source_fee' => 0.50,
        'source_total_debit' => 15.50,
        'delivered_currency' => 'BDT',
        'delivered_amount' => 1800,
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListAirtimeTopups::class)
        ->callAction(TestAction::make('cancelAndRefund')->table($topup));

    expect($topup->fresh()->status)->toBe('refunded')
        ->and((float) $wallet->fresh()->balance)->toBe(15.50)
        ->and(AdminAuditLog::query()->where('action', 'airtime.refund')->exists())->toBeTrue();
});

test('cards can be unfrozen and terminated by authorized staff', function () {
    $owner = manageAdmin(Admin::OWNER);
    $user = User::factory()->create();

    $card = VirtualCard::query()->create([
        'user_id' => $user->id,
        'provider_card_id' => 'strowallet_card_99',
        'holder_name' => 'Test Cardholder',
        'name' => 'Visa Platinum',
        'last4' => '9999',
        'currency' => 'USD',
        'balance' => 50,
        'status' => 'frozen',
        'kind' => 'reloadable',
    ]);

    // Mock Strowallet service
    $cardService = Mockery::mock(StrowalletVirtualCardService::class);
    $cardService->shouldReceive('setFreezeStatus')->with('strowallet_card_99', false)->andReturn(['status' => 'success']);
    $cardService->shouldReceive('terminateCard')->with('strowallet_card_99')->andReturn(['status' => 'success']);
    app()->instance(StrowalletVirtualCardService::class, $cardService);

    // Unfreeze
    Livewire::actingAs($owner, 'admin')
        ->test(ListCards::class)
        ->callAction(TestAction::make('unfreeze')->table($card));

    expect($card->fresh()->status)->toBe('active')
        ->and(AdminAuditLog::query()->where('action', 'card.unfreeze')->exists())->toBeTrue();

    // Terminate
    Livewire::actingAs($owner, 'admin')
        ->test(ListCards::class)
        ->callAction(TestAction::make('terminate')->table($card), [
            'reason' => 'Suspected stolen credentials reported by customer',
        ]);

    expect($card->fresh()->status)->toBe('canceled')
        ->and(AdminAuditLog::query()->where('action', 'card.terminate')->exists())->toBeTrue();
});

test('request money can be cancelled by admin', function () {
    $owner = manageAdmin(Admin::OWNER);
    $user = User::factory()->create();

    $req = RequestMoney::query()->create([
        'requester_id' => $user->id,
        'recipient_identifier' => 'victim@example.com',
        'amount' => 500,
        'currency' => 'USD',
        'status' => 'pending',
        'reference' => 'REQ-FRAUD-01',
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListRequestMoneys::class)
        ->callAction(TestAction::make('cancel')->table($req));

    expect($req->fresh()->status)->toBe('cancelled')
        ->and(AdminAuditLog::query()->where('action', 'request_money.cancel')->exists())->toBeTrue();
});

test('inactive payment links can be reactivated by admin', function () {
    $owner = manageAdmin(Admin::OWNER);
    $user = User::factory()->create();

    $link = PaymentLink::query()->create([
        'user_id' => $user->id,
        'slug' => 'invoice-reactivate-01',
        'amount' => 100,
        'currency' => 'USD',
        'note' => 'Test invoice note',
        'status' => PaymentLink::STATUS_INACTIVE,
    ]);

    Livewire::actingAs($owner, 'admin')
        ->test(ListPaymentLinks::class)
        ->callAction(TestAction::make('reactivate')->table($link));

    expect($link->fresh()->status)->toBe(PaymentLink::STATUS_ACTIVE)
        ->and(AdminAuditLog::query()->where('action', 'payment_link.reactivate')->exists())->toBeTrue();
});

test('app controls saves welcome screen and security policy rules', function () {
    $owner = manageAdmin(Admin::OWNER);

    Livewire::actingAs($owner, 'admin')
        ->test(AppControls::class)
        ->fillForm([
            'welcome_title' => 'Welcome to NyZen FinTech',
            'welcome_subtitle' => 'Global borders erased.',
            'welcome_kyc_required' => true,
            'welcome_next_steps' => "Step 1\nStep 2\nStep 3",
            'pin_min_length' => 4,
            'pin_max_length' => 8,
            'username_min_length' => 4,
            'username_max_length' => 25,
        ])
        ->call('save')
        ->assertHasNoFormErrors();

    expect(RegistrationSuccessSetting::current()->title)->toBe('Welcome to NyZen FinTech')
        ->and(RegistrationSuccessSetting::current()->kyc_required)->toBeTrue()
        ->and(TransactionPinPolicy::current()->min_length)->toBe(4)
        ->and(TransactionPinPolicy::current()->max_length)->toBe(8)
        ->and(UsernamePolicy::current()->min_length)->toBe(4)
        ->and(UsernamePolicy::current()->max_length)->toBe(25);
});
