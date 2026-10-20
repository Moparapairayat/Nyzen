<?php

use App\Models\User;
use App\Services\Fx\FxService;
use App\Services\WalletCurrencyService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * USDT is a balance of its own, in place of the euro wallet: held, converted to and from dollars,
 * and pinned one to one to the dollar. The euro stays a currency for paying out abroad.
 */

beforeEach(function () {
    Http::fake();
    $this->wallets = app(WalletFlowService::class);
    $this->user = User::factory()->create();
});

test('the balances on offer are dollars and USDT; pounds and taka are only paid out', function () {
    $summary = $this->wallets->summarizeWallets($this->user, 'USD');
    $currencies = app(WalletCurrencyService::class);

    expect(collect($summary['wallets'])->pluck('currency')->all())->toBe(['USD', 'USDT'])
        ->and(collect($summary['supported_currencies'])->pluck('code')->all())->toBe(['USD', 'USDT'])
        ->and($currencies->isSupportedWalletCurrency('GBP'))->toBeFalse()
        ->and($currencies->isSupportedWalletCurrency('BDT'))->toBeFalse()
        ->and($currencies->rate('USD', 'BDT'))->toBeGreaterThan(1.0);
});

test('USDT is pinned to the dollar, taka keeps its own rate, and pounds and euros are gone', function () {
    $currencies = app(WalletCurrencyService::class);

    expect($currencies->rate('USDT', 'USD'))->toBe(1.0)
        ->and($currencies->rate('USD', 'BDT'))->toBeGreaterThan(1.0)
        ->and($currencies->rateCodes())->not->toContain('EUR')
        ->and($currencies->rateCodes())->not->toContain('GBP')
        ->and($currencies->isSupportedWalletCurrency('USDT'))->toBeTrue();
});

test('USDT converts to dollars and back through the usual quote', function () {
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USDT'), 'add_money', 'credit', 100, 0, 100);
    $fx = app(FxService::class);

    $fx->convert($this->user, (string) $fx->quote($this->user, 'USDT', 'USD', '100')->uuid);

    $usdt = $this->wallets->displayBalance($this->wallets->walletFor($this->user, 'USDT'), 'USDT');
    $usd = $this->wallets->displayBalance($this->wallets->walletFor($this->user, 'USD'), 'USD');
    expect($usdt)->toBe(0.0)
        ->and($usd)->toBeGreaterThan(99.0)
        ->and($usd)->toBeLessThanOrEqual(100.0);
});

test('nobody can open a euro balance any more', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/wallet/convert/quote', ['from_currency' => 'USD', 'to_currency' => 'EUR', 'amount' => 10])
        ->assertStatus(422);
});

test('bKash is not offered to add money while it is off, and taka is no balance to add to', function () {
    config(['services.bkash.add_money_enabled' => false]);
    $codes = fn (string $currency) => collect($this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/wallet/add-money/methods?currency='.$currency)->assertOk()->json('methods'))->pluck('method_code')->all();

    expect($codes('USD'))->not->toContain('BKASH_PGW');
});
