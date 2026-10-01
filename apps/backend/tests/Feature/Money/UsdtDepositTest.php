<?php

use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * USDT deposits: a customer's own TRC20 address, and money on it credited to their USDT balance
 * only once Strowallet's history confirms it. The webhook alone is never believed.
 */

const USDT_ADDRESS = 'TXDUzr1QwaaNjL5rnhVEKHHrecpwyfifLF';

beforeEach(function () {
    config([
        'services.strowallet.public_key' => 'pub_test',
        'services.strowallet.mode' => 'live',
        'services.strowallet.usdt.min_deposit' => 5,
        'services.strowallet.usdt.review_above' => 2000,
        'services.strowallet.usdt.fee_percent' => 0,
        'app.url' => 'https://api.nyzen.test',
    ]);
    $this->history = [];
    $this->sentWebhookUrl = null;
    Http::fake(function ($request) {
        if (str_contains($request->url(), 'generate-address')) {
            $this->sentWebhookUrl = $request['webhook_url'];

            return Http::response(['message' => 'address generated.', 'address' => USDT_ADDRESS]);
        }
        if (str_contains($request->url(), 'get-usdt-history')) {
            return Http::response(['success' => true, 'data' => $this->history]);
        }

        return Http::response();
    });
    $this->user = User::factory()->create();
});

function usdtArrived($test, string $hash, string $amount, string $status = 'success'): void
{
    $test->history[] = [
        'hash' => $hash, 'amount' => $amount, 'type' => 'credit', 'status' => $status,
        'currency' => 'USDT', 'address' => USDT_ADDRESS, 'chain' => 'TRX',
    ];
}

function usdtOfUser(User $user): float
{
    $wallets = app(WalletFlowService::class);

    return $wallets->displayBalance($wallets->walletFor($user, 'USDT'), 'USDT');
}

function openDepositScreen($test)
{
    return $test->actingAs($test->user, 'sanctum')->getJson('/api/v1/wallet/add-money/usdt');
}

function webhookToken($test): string
{
    return basename((string) $test->sentWebhookUrl);
}

test('a customer gets one address for good, with its own webhook secret', function () {
    openDepositScreen($this)->assertOk()->assertJsonPath('address', USDT_ADDRESS)->assertJsonPath('network', 'TRC20');
    openDepositScreen($this)->assertOk();

    expect(UsdtDepositAddress::query()->count())->toBe(1)
        ->and($this->sentWebhookUrl)->toStartWith('https://api.nyzen.test/api/v1/webhooks/usdt/')
        ->and(strlen(webhookToken($this)))->toBe(48);
    Http::assertSentCount(1);
});

test('money confirmed by the history is credited once, however often it is reported', function () {
    openDepositScreen($this);
    usdtArrived($this, 'hash-1', '25.00');
    $hook = ['event' => 'usdt.receive.success', 'hash' => 'hash-1', 'type' => 'credit', 'amount' => '25.00', 'status' => 'success'];

    $this->postJson('/api/v1/webhooks/usdt/'.webhookToken($this), $hook)->assertOk();
    $this->postJson('/api/v1/webhooks/usdt/'.webhookToken($this), $hook)->assertOk();
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check')->assertOk()
        ->assertJsonPath('deposits.0.status', 'credited');

    expect(usdtOfUser($this->user))->toBe(25.0)
        ->and(UsdtDeposit::query()->count())->toBe(1);
});

test('a webhook for money the history does not show credits nothing', function () {
    openDepositScreen($this);

    $this->postJson('/api/v1/webhooks/usdt/'.webhookToken($this), [
        'event' => 'usdt.receive.success', 'hash' => 'forged', 'type' => 'credit', 'amount' => '5000', 'status' => 'success',
    ])->assertOk();

    expect(usdtOfUser($this->user))->toBe(0.0)
        ->and(UsdtDeposit::query()->where('tx_hash', 'forged')->value('status'))->toBe('held');
});

test('a held deposit is credited once the history shows it', function () {
    openDepositScreen($this);
    $this->postJson('/api/v1/webhooks/usdt/'.webhookToken($this), ['hash' => 'late', 'type' => 'credit', 'amount' => '40'])->assertOk();
    expect(usdtOfUser($this->user))->toBe(0.0);

    usdtArrived($this, 'late', '40.00');
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check')->assertOk();

    expect(usdtOfUser($this->user))->toBe(40.0);
});

test('an unknown webhook secret is turned away', function () {
    $this->postJson('/api/v1/webhooks/usdt/'.str_repeat('a', 48), ['hash' => 'x', 'amount' => '10'])->assertNotFound();
});

test('small, large, failed and outgoing transfers are not credited automatically', function () {
    openDepositScreen($this);
    usdtArrived($this, 'tiny', '2.00');
    usdtArrived($this, 'huge', '5000.00');
    usdtArrived($this, 'failed', '50.00', 'failed');
    $this->history[] = ['hash' => 'out', 'amount' => '30', 'type' => 'debit', 'status' => 'success', 'currency' => 'USDT'];

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check')->assertOk();

    expect(usdtOfUser($this->user))->toBe(0.0)
        ->and(UsdtDeposit::query()->pluck('status', 'tx_hash')->all())->toBe(['tiny' => 'held', 'huge' => 'held']);
});

test('operations can approve a held deposit, once', function () {
    openDepositScreen($this);
    usdtArrived($this, 'huge', '5000.00');
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check');
    $id = UsdtDeposit::query()->where('tx_hash', 'huge')->value('id');

    $this->artisan('usdt:deposits', ['action' => 'approve', 'id' => $id])->assertSuccessful();
    $this->artisan('usdt:deposits', ['action' => 'approve', 'id' => $id])->assertFailed();

    expect(usdtOfUser($this->user))->toBe(5000.0);
});

test('USDT appears as the way to add to the USDT balance, and cannot be booked as an intent', function () {
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/methods?currency=USDT')
        ->assertOk()
        ->assertJsonFragment(['method_code' => 'USDT_TRC20', 'gateway' => 'usdt_address']);

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/wallet/add-money/intent', ['method_code' => 'USDT_TRC20', 'amount' => 20, 'currency' => 'USDT'])
        ->assertStatus(422);
});
