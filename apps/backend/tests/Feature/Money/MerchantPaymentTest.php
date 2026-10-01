<?php

use App\Models\Posting;
use App\Models\User;
use App\Services\Ledger\LedgerService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Paying someone from the Pay screen: the money leaves the payer's wallet and arrives in the
 * payee's, and a name that is no NyZen account is refused instead of charged into thin air.
 */

beforeEach(function () {
    Http::fake();
    $this->wallets = app(WalletFlowService::class);
    $this->shop = User::factory()->create(['name' => 'Rafi Store', 'username' => 'rafistore']);
    $this->payer = User::factory()->identityVerified()->create(['name' => 'Mina Payer', 'transaction_pin' => '482915']);
    $this->wallets->record($this->payer, $this->wallets->walletFor($this->payer, 'USD'), 'add_money', 'credit', 100, 0, 100);
});

function usdBalanceOf(User $user): float
{
    $wallets = app(WalletFlowService::class);

    return $wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD');
}

function payFromPayScreen($test, array $body)
{
    return $test->actingAs($test->payer, 'sanctum')
        ->postJson('/api/v1/wallet/payment/create', $body + ['amount' => 30, 'pin' => '482915', 'currency' => 'USD']);
}

test('the payee receives what the payer paid', function () {
    payFromPayScreen($this, ['recipient' => '@rafistore', 'merchant' => 'Rafi Store'])
        ->assertOk()
        ->assertJsonPath('wallet.payment.status', 'COMPLETED')
        ->assertJsonPath('wallet.payment.merchant', 'Rafi Store');

    expect(usdBalanceOf($this->payer))->toBe(70.0)
        ->and(usdBalanceOf($this->shop))->toBe(30.0)
        ->and($this->shop->transactions()->where('type', 'make_payment_received')->count())->toBe(1);
});

test('an older app that sends only the handle as the merchant still pays the right account', function () {
    payFromPayScreen($this, ['merchant' => 'rafistore'])->assertOk();

    expect(usdBalanceOf($this->shop))->toBe(30.0);
});

test('a name that is no NyZen account is refused and nothing is charged', function () {
    payFromPayScreen($this, ['merchant' => 'Some Corner Shop'])->assertStatus(422)->assertJsonValidationErrors('recipient');

    expect(usdBalanceOf($this->payer))->toBe(100.0);
});

test('nobody can pay themselves', function () {
    $this->payer->forceFill(['username' => 'mina'])->save();

    payFromPayScreen($this, ['recipient' => '@mina'])->assertStatus(422);

    expect(usdBalanceOf($this->payer))->toBe(100.0);
});

test('a wrong PIN moves no money', function () {
    payFromPayScreen($this, ['recipient' => '@rafistore', 'pin' => '000000'])->assertStatus(422);

    expect(usdBalanceOf($this->payer))->toBe(100.0)
        ->and(usdBalanceOf($this->shop))->toBe(0.0);
});

test('the payments leave the transit account and the whole ledger balanced', function () {
    payFromPayScreen($this, ['recipient' => '@rafistore'])->assertOk();

    $ledger = app(LedgerService::class);
    $net = Posting::query()
        ->selectRaw("SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE -amount_minor END) as net")
        ->value('net');

    expect($ledger->system(LedgerService::PURPOSE_P2P_TRANSIT, 'USD')->fresh()->balance()->toDecimal())->toBe('0.00')
        ->and((int) $net)->toBe(0);
});
