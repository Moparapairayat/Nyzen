<?php

use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * USDT deposits: a customer's own TRC20 address from ZiiroPay, and money on it credited to their
 * USDT balance only once the TRON blockchain shows a confirmed transfer of real USDT. The webhook
 * alone is never believed.
 */

const USDT_ADDRESS = 'TXDUzr1QwaaNjL5rnhVEKHHrecpwyfifLF';

beforeEach(function () {
    config([
        'services.ziiropay.public_key' => 'ziiro_test',
        'services.ziiropay.mode' => 'live',
        'services.strowallet.usdt.min_deposit' => 5,
        'services.strowallet.usdt.review_above' => 2000,
        'services.strowallet.usdt.fee_percent' => 0,
        'services.strowallet.usdt.fee_fixed' => 0,
        'app.url' => 'https://api.nyzen.test',
        'services.strowallet.public_key' => 'stro_test',
    ]);
    $this->history = [];
    $this->stroHistory = [];
    $this->sentWebhookUrl = null;
    $this->newAddress = USDT_ADDRESS;
    $this->providerBalance = '0';
    Http::fake(function ($request) {
        if (str_contains($request->url(), 'generate-address')) {
            parse_str((string) parse_url($request->url(), PHP_URL_QUERY), $query);
            $this->sentWebhookUrl = $query['webhook_url'] ?? null;

            return Http::response(['message' => 'address generated.', 'address' => $this->newAddress]);
        }
        if (str_contains($request->url(), 'wallet/balance/USD')) {
            return Http::response(['balance' => $this->providerBalance]);
        }
        if (str_contains($request->url(), 'get-usdt-history')) {
            return Http::response(['transactions' => $this->stroHistory]);
        }
        if (str_contains($request->url(), '/transactions/trc20')) {
            return Http::response(['success' => true, 'data' => $this->history]);
        }

        return Http::response();
    });
    $this->user = User::factory()->create();
});

/** A confirmed transfer on the chain, as TronGrid reports it (value in the token's 6 decimals). */
function usdtArrived($test, string $hash, string $amount, string $to = USDT_ADDRESS, string $contract = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'): void
{
    $test->history[] = [
        'transaction_id' => $hash, 'to' => $to, 'from' => 'TSenderAddressxxxxxxxxxxxxxxxxxxxx', 'type' => 'Transfer',
        'value' => (string) (int) round((float) $amount * 1_000_000),
        'token_info' => ['symbol' => 'USDT', 'address' => $contract, 'decimals' => 6, 'name' => 'Tether USD'],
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
    Http::assertSentCount(2); // the address is made once; opening it also looks for deposits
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

test('small, large, outgoing and look-alike transfers are not credited automatically', function () {
    openDepositScreen($this);
    usdtArrived($this, 'tiny', '2.00');
    usdtArrived($this, 'huge', '5000.00');
    // Sent from this address to someone else, and a look-alike token minted as "USDT".
    usdtArrived($this, 'out', '30.00', 'TSomeoneElsexxxxxxxxxxxxxxxxxxxxxx');
    usdtArrived($this, 'fake-token', '50.00', USDT_ADDRESS, 'TFakeUsdtContractxxxxxxxxxxxxxxxxx');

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

test('a placeholder address made in sandbox is replaced by a real one once live, keeping its deposits', function () {
    UsdtDepositAddress::query()->create([
        'user_id' => $this->user->id, 'network' => 'TRC20', 'address' => 'FAKEB4MPLTLTSJMVWYC', 'mode' => 'sandbox',
        'webhook_token_hash' => hash('sha256', 'old'),
    ]);

    openDepositScreen($this)->assertOk()->assertJsonPath('address', USDT_ADDRESS);

    expect(UsdtDepositAddress::query()->where('user_id', $this->user->id)->count())->toBe(1)
        ->and(UsdtDepositAddress::query()->value('mode'))->toBe('live');
});

test('live, an address that is not a real TRON address is never handed out', function () {
    $this->newAddress = 'FAKEB4MPLTLTSJMVWYC';

    openDepositScreen($this)->assertStatus(503);

    expect(UsdtDepositAddress::query()->count())->toBe(0);
});

test('the daily check finds when Strowallet holds less than customers own', function () {
    openDepositScreen($this);
    usdtArrived($this, 'hash-1', '25.00');
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check');
    $this->providerBalance = '10';

    $report = app(App\Services\UsdtDepositService::class)->reconcile();

    expect($report['owed'])->toBe(25.0)
        ->and($report['provider_usd'])->toBe(10.0)
        ->and($report['short_by'])->toBe(15.0)
        ->and($report['ok'])->toBeFalse();
    $this->artisan('usdt:reconcile')->assertFailed();
});

test('the daily check is quiet when Strowallet holds enough', function () {
    $this->providerBalance = '500';

    expect(app(App\Services\UsdtDepositService::class)->reconcile()['ok'])->toBeTrue();
    $this->artisan('usdt:reconcile')->expectsOutputToContain('USDT adds up')->assertSuccessful();
});

test('opening the screen finds a deposit by itself, without the webhook', function () {
    openDepositScreen($this);
    usdtArrived($this, 'quiet', '30.00');
    UsdtDepositAddress::query()->update(['last_checked_at' => now()->subMinute()]);

    openDepositScreen($this)->assertOk()->assertJsonPath('deposits.0.status', 'credited');

    expect(usdtOfUser($this->user))->toBe(30.0);
});

test('an address on screen recently is checked by the schedule even if the webhook never comes', function () {
    openDepositScreen($this);
    usdtArrived($this, 'missed-hook', '12.00');
    UsdtDepositAddress::query()->update(['last_checked_at' => now()->subMinutes(5)]);

    $this->artisan('usdt:sync', ['tier' => 'recent'])->expectsOutputToContain('settled 1 deposit')->assertSuccessful();

    expect(usdtOfUser($this->user))->toBe(12.0);
});

test('the daily pass reaches addresses nobody has looked at for a while', function () {
    openDepositScreen($this);
    usdtArrived($this, 'old-address', '8.00');
    UsdtDepositAddress::query()->update(['last_viewed_at' => now()->subDays(40), 'created_at' => now()->subDays(40), 'last_checked_at' => now()->subDay()]);

    $this->artisan('usdt:sync', ['tier' => 'recent'])->expectsOutputToContain('Checked 0')->assertSuccessful();
    $this->artisan('usdt:sync', ['tier' => 'all'])->expectsOutputToContain('settled 1 deposit')->assertSuccessful();

    expect(usdtOfUser($this->user))->toBe(8.0);
});

test('a deposit passes on the deposit fee, and the customer sees what arrived and what was added', function () {
    config(['services.strowallet.usdt.fee_fixed' => 0.2, 'services.strowallet.usdt.fee_percent' => 1.5]);
    openDepositScreen($this);
    usdtArrived($this, 'with-fee', '100.00');

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check')
        ->assertOk()
        ->assertJsonPath('deposits.0.amount', 100)
        ->assertJsonPath('deposits.0.credited_amount', 98.3);

    // 0.20 + 1.5% of 100 = 1.70
    expect(usdtOfUser($this->user))->toBe(98.3);
});

test('an off-chain deposit waits for a person, with a reason that says where to check it', function () {
    openDepositScreen($this);

    $this->postJson('/api/v1/webhooks/usdt/'.webhookToken($this), [
        'hash' => 'offChain-df1668', 'type' => 'credit', 'action' => 'receive_usdt', 'channel' => 'offchain', 'amount' => '5',
    ])->assertOk();

    $deposit = UsdtDeposit::query()->where('tx_hash', 'offChain-df1668')->firstOrFail();
    expect($deposit->status)->toBe('held')
        ->and($deposit->hold_reason)->toContain('ZiiroPay dashboard')
        ->and(usdtOfUser($this->user))->toBe(0.0);

    $this->artisan('usdt:deposits', ['action' => 'approve', 'id' => $deposit->id])->assertSuccessful();
    expect(usdtOfUser($this->user))->toBe(5.0);
});

const OLD_ADDRESS = 'TNjWoGrU2i9uMWbxwgdumRWr2QYy5bQXhn';
const OLD_TOKEN = 'oooooooooooooooooooooooooooooooooooooooooooooooo';

function oldStrowalletAddress($test): UsdtDepositAddress
{
    return UsdtDepositAddress::query()->create([
        'user_id' => $test->user->id, 'network' => 'TRC20', 'provider' => 'strowallet', 'address' => OLD_ADDRESS, 'mode' => 'live',
        'webhook_token_hash' => hash('sha256', OLD_TOKEN),
    ]);
}

test('an address StroWallet made gives way to a ZiiroPay one, and the old one is kept', function () {
    $old = oldStrowalletAddress($this);

    openDepositScreen($this)->assertOk()
        ->assertJsonPath('address', USDT_ADDRESS)
        ->assertJsonPath('previous_address.address', OLD_ADDRESS);

    expect($old->fresh()->retired_at)->not->toBeNull()
        ->and(UsdtDepositAddress::query()->where('address', USDT_ADDRESS)->value('provider'))->toBe('ziiropay');

    // Seen again: the same new address, nothing made twice.
    openDepositScreen($this)->assertOk()->assertJsonPath('address', USDT_ADDRESS);
    expect(UsdtDepositAddress::query()->count())->toBe(2);
});

test('money sent to the old address after the change still reaches the customer', function () {
    oldStrowalletAddress($this);
    openDepositScreen($this);

    usdtArrived($this, 'chain-old-1', '25', OLD_ADDRESS);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check')->assertOk();

    expect(usdtOfUser($this->user))->toBe(25.0);
});

test('while ZiiroPay cannot make an address, the old one is still shown', function () {
    oldStrowalletAddress($this);
    $this->newAddress = '';

    openDepositScreen($this)->assertOk()->assertJsonPath('address', OLD_ADDRESS)->assertJsonPath('previous_address', null);
});

test('an off-chain deposit to an old StroWallet address is credited once StroWallet confirms it', function () {
    oldStrowalletAddress($this);
    $hook = ['hash' => 'offChain-aa11', 'type' => 'credit', 'channel' => 'offchain', 'amount' => '10'];

    // Not in StroWallet's history yet: held.
    $this->postJson('/api/v1/webhooks/usdt/'.OLD_TOKEN, $hook)->assertOk();
    expect(UsdtDeposit::query()->value('status'))->toBe('held')
        ->and(usdtOfUser($this->user))->toBe(0.0);

    $this->stroHistory = [['hash' => 'offChain-aa11', 'amount' => '10', 'type' => 'credit', 'channel' => 'offchain', 'status' => 'success']];
    $this->postJson('/api/v1/webhooks/usdt/'.OLD_TOKEN, $hook)->assertOk();
    $this->postJson('/api/v1/webhooks/usdt/'.OLD_TOKEN, $hook)->assertOk();

    expect(UsdtDeposit::query()->value('status'))->toBe('credited')
        ->and(usdtOfUser($this->user))->toBe(10.0);
});

test('StroWallet history entries that are outgoing, unfinished or on-chain are not credited from it', function () {
    oldStrowalletAddress($this);
    $this->stroHistory = [
        ['hash' => 'offChain-out', 'amount' => '10', 'type' => 'debit', 'channel' => 'offchain', 'status' => 'success'],
        ['hash' => 'offChain-wait', 'amount' => '10', 'type' => 'credit', 'channel' => 'offchain', 'status' => 'pending'],
        ['hash' => 'abc123onchain', 'amount' => '10', 'type' => 'credit', 'channel' => 'onchain', 'status' => 'success'],
    ];

    $this->artisan('usdt:sync', ['tier' => 'all'])->assertSuccessful();

    expect(UsdtDeposit::query()->count())->toBe(0);
});

test('a ZiiroPay address never asks StroWallet', function () {
    openDepositScreen($this);
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check')->assertOk();

    Http::assertNotSent(fn ($request) => str_contains($request->url(), 'get-usdt-history'));
});
