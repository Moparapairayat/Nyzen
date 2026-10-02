<?php

use App\Models\Admin;
use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/*
 * The admin panel: team accounts of their own, each role seeing only its part, and every change
 * made through the app's own services and written down.
 */

function teamMember(string $role = Admin::OWNER, bool $withAuthenticator = true): Admin
{
    $admin = Admin::query()->create([
        'name' => ucfirst($role), 'email' => $role.'@nyzen.test', 'password' => 'a-long-password-123', 'role' => $role, 'is_active' => true,
    ]);
    if ($withAuthenticator) {
        $admin->saveAppAuthenticationSecret('JBSWY3DPEHPK3PXP');
    }

    return $admin;
}

function heldDeposit(): UsdtDeposit
{
    $user = User::factory()->create();
    $address = UsdtDepositAddress::query()->create([
        'user_id' => $user->id, 'network' => 'TRC20', 'provider' => 'ziiropay', 'address' => 'TXDUzr1QwaaNjL5rnhVEKHHrecpwyfifLF', 'mode' => 'live',
        'webhook_token_hash' => hash('sha256', 'x'),
    ]);

    return UsdtDeposit::query()->create([
        'user_id' => $user->id, 'usdt_deposit_address_id' => $address->id, 'tx_hash' => 'offChain-abc', 'amount' => 25,
        'status' => UsdtDeposit::HELD, 'hold_reason' => 'Off-chain transfer',
    ]);
}

test('a customer account cannot open the admin panel', function () {
    $this->actingAs(User::factory()->create())->get('/admin')->assertRedirect('/admin/login');
});

test('the owner sees the USDT queue', function () {
    heldDeposit();

    $this->actingAs(teamMember(), 'admin')->get('/admin/usdt-deposits')->assertOk()->assertSee('offChain-abc');
});

test('support cannot open the money queues', function () {
    $this->actingAs(teamMember(Admin::SUPPORT), 'admin')->get('/admin/usdt-deposits')->assertForbidden();
});

test('a team member without an authenticator app is sent to set one up', function () {
    $this->actingAs(teamMember(Admin::OWNER, withAuthenticator: false), 'admin')->get('/admin/usdt-deposits')
        ->assertRedirect();
});

test('approving a held USDT deposit credits the customer and is written down', function () {
    config(['services.strowallet.usdt.fee_percent' => 0, 'services.strowallet.usdt.fee_fixed' => 0]);
    $deposit = heldDeposit();
    $admin = teamMember(Admin::OPERATIONS);

    Livewire\Livewire::actingAs($admin, 'admin')
        ->test(App\Filament\Resources\UsdtDeposits\Pages\ListUsdtDeposits::class)
        ->callAction(Filament\Actions\Testing\TestAction::make('approve')->table($deposit));

    $wallets = app(WalletFlowService::class);
    expect($deposit->fresh()->status)->toBe('credited')
        ->and($wallets->displayBalance($wallets->walletFor($deposit->user, 'USDT'), 'USDT'))->toBe(25.0)
        ->and(App\Models\AdminAuditLog::query()->where('action', 'usdt.approve')->where('admin_id', $admin->id)->exists())->toBeTrue();
});
