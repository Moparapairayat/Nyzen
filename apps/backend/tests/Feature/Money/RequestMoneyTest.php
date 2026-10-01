<?php

use App\Models\RequestMoney;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Asking someone for money: they pay it once or decline it once, and a request that's been
 * paid can't be turned back into a declined one.
 */

beforeEach(function () {
    Http::fake();
    $this->wallets = app(WalletFlowService::class);
    $this->asker = User::factory()->create(['name' => 'Rafi Asker', 'username' => 'rafi', 'account_status' => 'active']);
    $this->payer = User::factory()->identityVerified()->create(['name' => 'Mina Payer', 'username' => 'mina', 'transaction_pin' => '482915', 'account_status' => 'active']);
    $this->wallets->record($this->payer, $this->wallets->walletFor($this->payer, 'USD'), 'add_money', 'credit', 100, 0, 100);
});

function usdOf(User $user): float
{
    $wallets = app(WalletFlowService::class);

    return $wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD');
}

function askMina($test): RequestMoney
{
    $test->actingAs($test->asker, 'sanctum')
        ->postJson('/api/v1/wallet/request-money/create', ['recipient' => '@mina', 'amount' => 20, 'currency' => 'USD'])
        ->assertSuccessful();

    return RequestMoney::query()->latest('id')->firstOrFail();
}

function answer($test, RequestMoney $request, string $action)
{
    return $test->actingAs($test->payer, 'sanctum')
        ->postJson("/api/v1/wallet/request-money/{$request->id}/respond", ['action' => $action, 'pin' => '482915']);
}

test('a request is paid once, however many times it is approved', function () {
    $request = askMina($this);

    answer($this, $request, 'approve')->assertOk();
    answer($this, $request, 'approve')->assertOk();

    expect(usdOf($this->payer))->toBe(80.0)
        ->and(usdOf($this->asker))->toBe(20.0)
        ->and($request->fresh()->status)->toBe('APPROVED');
});

test('a paid request cannot be turned into a declined one', function () {
    $request = askMina($this);
    answer($this, $request, 'approve')->assertOk();

    answer($this, $request, 'reject')->assertOk()->assertJsonPath('status', 'APPROVED');

    expect($request->fresh()->status)->toBe('APPROVED')
        ->and(usdOf($this->asker))->toBe(20.0);
});

test('a declined request moves no money', function () {
    $request = askMina($this);

    answer($this, $request, 'reject')->assertOk()->assertJsonPath('status', 'REJECTED');

    expect(usdOf($this->payer))->toBe(100.0)
        ->and(usdOf($this->asker))->toBe(0.0);
});
