<?php

use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Models\ZiiropaySubaccount;
use App\Services\UsdtDepositService;
use App\Services\WalletFlowService;
use App\Support\UsdtNetworks;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * USDT deposits: a customer's own TRC20 address, made by ZiiroPay in a sub-account of their own,
 * and money on it credited to their USDT balance only once ZiiroPay's history of that sub-account
 * shows it. The webhook alone is never believed.
 */

const USDT_ADDRESS = 'TXDUzr1QwaaNjL5rnhVEKHHrecpwyfifLF';
const BSC_ADDRESS = '0x8ba1f109551bD432803012645Ac136ddd64DBA72';
const SOL_ADDRESS = '9t4nL2okTveFgdDPNMMi6rHBeJ5Hwfw5Pwc3ZxSWLUqn';

beforeEach(function () {
    config([
        'services.ziiropay.public_key' => 'ziiro_test',
        'services.ziiropay.mode' => 'live',
        'services.usdt.min_deposit' => 5,
        'services.usdt.review_above' => 2000,
        'services.usdt.fee_percent' => 0,
        'services.usdt.fee_fixed' => 0,
        'services.ziiropay.base_url' => 'https://ziiropay.test/api',
        'services.ziiropay.webhook_token' => 'hook-z',
        'services.usdt.networks' => 'TRC20,BEP20,SOL',
        'services.usdt.coins' => 'USDT,USDC',
    ]);
    $this->subHistory = [];
    $this->subOpened = [];
    $this->subAddresses = [];
    $this->subBalances = [];
    $this->coinsAsked = [];
    $this->newAddress = USDT_ADDRESS;
    $this->chainAddresses = ['bsc' => BSC_ADDRESS, 'solana' => SOL_ADDRESS];
    $this->nextSubId = 'sub_test1';
    Http::fake(function ($request) {
        $url = $request->url();
        if (str_contains($url, '/CreateSubAcct')) {
            $this->subOpened[] = $request->data();

            return Http::response(['success' => true, 'mode' => $request['mode'], 'data' => ['sub_id' => $this->nextSubId, 'usdt_balance' => '0.000000']]);
        }
        if (str_contains($url, '/Getsubdetails')) {
            $subId = (string) $request['sub_id'];
            if (array_key_exists($subId, $this->subBalances) && $this->subBalances[$subId] === null) {
                return Http::response(['success' => false, 'message' => 'Unavailable'], 503);
            }

            return Http::response(['success' => true, 'data' => [
                'sub_id' => $subId, 'addresses' => $this->subAddresses, 'usdt_balance' => $this->subBalances[$subId] ?? '0.000000',
            ]]);
        }
        if (str_contains($url, '/GenerateCoins')) {
            $this->coinsAsked[] = $request->data();
            $chain = (string) $request['chain'];

            return Http::response(['success' => true, 'data' => ['sub_id' => 'sub_test1', 'token' => 'USDT', 'chain' => $chain, 'address' => $this->chainAddresses[$chain] ?? $this->newAddress, 'memo' => null]]);
        }
        if (str_contains($url, '/GetSubHistory')) {
            return Http::response(['success' => true, 'data' => $this->subHistory]);
        }

        return Http::response(['success' => false], 404);
    });
    $this->user = User::factory()->create();
});

/** Real USDT arriving: the completed credit ZiiroPay lists in the sub-account's history. */
function usdtArrived($test, string $hash, string $amount, string $type = 'credit', string $status = 'completed', string $token = 'USDT', string $chain = 'TRON', string $fee = '0.000000'): void
{
    $test->subHistory[] = [
        'sub_id' => 'sub_test1', 'amount' => $amount, 'fee' => $fee, 'trx_type' => $type, 'status' => $status,
        'details' => "Received {$token} on {$chain}. Hash: {$hash}", 'trx' => 'RCV_'.$hash, 'created_at' => now()->toIso8601String(),
    ];
}

function openNetwork($test, string $network)
{
    return $test->actingAs($test->user, 'sanctum')->getJson('/api/v1/wallet/add-money/usdt?network='.$network);
}

/** ZiiroPay's dashboard webhook telling us USDT came in on the customer's address. */
function coinWebhook($test, array $payload = [])
{
    return $test->postJson('/api/v1/webhooks/ziiropay/hook-z', $payload + [
        'event' => 'coin.received.success', 'type' => 'credit', 'chain' => 'tron', 'action' => 'receive_usdt',
        'address' => USDT_ADDRESS, 'channel' => 'onchain', 'status' => 'success', 'currency' => 'USDT',
    ]);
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

function checkForDeposit($test)
{
    return $test->actingAs($test->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check');
}

test('a customer gets one address for good, in a ZiiroPay sub-account of their own', function () {
    $this->user->forceFill(['firstname' => 'Mopara', 'lastname' => 'Ayat', 'phone' => '01924115550', 'country_code' => 'BD', 'city' => 'Dhaka', 'state' => '', 'address' => ''])->save();
    \App\Models\Country::query()->updateOrCreate(['code' => 'BD'], ['name' => 'Bangladesh', 'dial_code' => '+880', 'is_active' => true]);

    openDepositScreen($this)->assertOk()->assertJsonPath('address', USDT_ADDRESS)->assertJsonPath('network', 'TRC20');
    openDepositScreen($this)->assertOk();

    expect(UsdtDepositAddress::query()->count())->toBe(1)
        ->and(UsdtDepositAddress::query()->value('sub_id'))->toBe('sub_test1')
        ->and($this->subOpened)->toHaveCount(1)
        ->and($this->subOpened[0])->toMatchArray([
            'firstname' => 'Mopara', 'lastname' => 'Ayat', 'phone' => '8801924115550', 'country' => 'Bangladesh',
            'city' => 'Dhaka', 'state' => 'Dhaka', 'address' => 'Dhaka', 'public_key' => 'ziiro_test', 'mode' => 'live',
        ])
        ->and($this->coinsAsked)->toHaveCount(1)
        ->and($this->coinsAsked[0])->toMatchArray(['sub_id' => 'sub_test1', 'token' => 'USDT', 'chain' => 'tron']);
});

test('an address the sub-account already has is used, not made twice', function () {
    $this->subAddresses = [['token' => 'USDT', 'chain' => 'tron', 'address' => USDT_ADDRESS, 'memo' => null]];

    openDepositScreen($this)->assertOk()->assertJsonPath('address', USDT_ADDRESS);

    expect($this->coinsAsked)->toBeEmpty();
});

test('money confirmed by the history is credited once, however often it is reported', function () {
    openDepositScreen($this);
    usdtArrived($this, 'hash-1', '25.00');
    $hook = ['hash' => 'hash-1', 'amount' => '25.00'];

    coinWebhook($this, $hook)->assertOk();
    coinWebhook($this, $hook)->assertOk();
    checkForDeposit($this)->assertOk()->assertJsonPath('deposits.0.status', 'credited');

    expect(usdtOfUser($this->user))->toBe(25.0)
        ->and(UsdtDeposit::query()->count())->toBe(1);
});

test('a webhook for money the history does not show credits nothing', function () {
    openDepositScreen($this);

    coinWebhook($this, ['hash' => 'forged', 'amount' => '5000'])->assertOk();

    expect(usdtOfUser($this->user))->toBe(0.0)
        ->and(UsdtDeposit::query()->where('tx_hash', 'forged')->value('status'))->toBe('held')
        ->and(UsdtDeposit::query()->where('tx_hash', 'forged')->value('hold_reason'))->toBe(UsdtDepositService::NOT_IN_HISTORY_REASON);
});

test('a held deposit is credited once the history shows it', function () {
    openDepositScreen($this);
    coinWebhook($this, ['hash' => 'late', 'amount' => '40'])->assertOk();
    expect(usdtOfUser($this->user))->toBe(0.0);

    usdtArrived($this, 'late', '40.00');
    checkForDeposit($this)->assertOk();

    expect(usdtOfUser($this->user))->toBe(40.0);
});

test('a coin webhook without our token, or for an address that is not ours, changes nothing', function () {
    openDepositScreen($this);
    usdtArrived($this, 'hash-2', '25.00');

    $this->postJson('/api/v1/webhooks/ziiropay/wrong', ['event' => 'coin.received.success', 'address' => USDT_ADDRESS, 'hash' => 'hash-2'])->assertNotFound();
    coinWebhook($this, ['hash' => 'hash-2', 'address' => 'TSomeoneElsexxxxxxxxxxxxxxxxxxxxxx'])->assertOk();

    expect(usdtOfUser($this->user))->toBe(0.0)
        ->and(UsdtDeposit::query()->count())->toBe(0);
});

test('money sent out of the sub-account, unfinished credits and other tokens are never credited', function () {
    openDepositScreen($this);
    usdtArrived($this, 'sent', '30', type: 'debit');
    usdtArrived($this, 'waiting', '30', status: 'pending');
    usdtArrived($this, 'dai', '30', token: 'DAI');

    checkForDeposit($this)->assertOk();

    expect(usdtOfUser($this->user))->toBe(0.0)
        ->and(UsdtDeposit::query()->count())->toBe(0);
});

test('an off-chain deposit is credited once ZiiroPay lists it, with no one needed', function () {
    openDepositScreen($this);
    coinWebhook($this, ['hash' => 'offChain-77', 'channel' => 'offchain', 'amount' => '6'])->assertOk();
    expect(usdtOfUser($this->user))->toBe(0.0);

    usdtArrived($this, 'offChain-77', '6');
    coinWebhook($this, ['hash' => 'offChain-77', 'channel' => 'offchain', 'amount' => '6'])->assertOk();

    expect(usdtOfUser($this->user))->toBe(6.0)
        ->and(UsdtDeposit::query()->value('status'))->toBe('credited');
});

test('small and large deposits are not credited automatically', function () {
    openDepositScreen($this);
    usdtArrived($this, 'tiny', '2.00');
    usdtArrived($this, 'huge', '5000.00');

    checkForDeposit($this)->assertOk();

    expect(usdtOfUser($this->user))->toBe(0.0)
        ->and(UsdtDeposit::query()->pluck('status', 'tx_hash')->all())->toBe(['tiny' => 'held', 'huge' => 'held']);
});

test('operations can approve a held deposit, once', function () {
    openDepositScreen($this);
    usdtArrived($this, 'huge', '5000.00');
    checkForDeposit($this);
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

test('with no mode of its own, USDT follows ZiiroPay\'s mode', function () {
    config(['services.usdt.mode' => null, 'services.ziiropay.mode' => 'sandbox']);
    $this->newAddress = 'sandbox-placeholder-address';

    openDepositScreen($this)->assertOk();

    expect($this->subOpened[0]['mode'])->toBe('sandbox')
        ->and(UsdtDepositAddress::query()->value('mode'))->toBe('sandbox');
});

test('a sandbox address is replaced in place once live, in a live sub-account, keeping its deposits', function () {
    config(['services.ziiropay.mode' => 'sandbox']);
    $this->newAddress = 'sandbox-placeholder-address';
    $this->nextSubId = 'sub_sandbox';
    openDepositScreen($this)->assertOk();

    // The server goes live (a fresh service reads the new mode, as after a deploy).
    config(['services.ziiropay.mode' => 'live']);
    $this->newAddress = USDT_ADDRESS;
    $this->nextSubId = 'sub_test1';
    $live = app()->make(UsdtDepositService::class)->addressFor($this->user);

    expect($live->address)->toBe(USDT_ADDRESS)
        ->and(UsdtDepositAddress::query()->count())->toBe(1)
        ->and(UsdtDepositAddress::query()->first()->only(['mode', 'sub_id']))->toBe(['mode' => 'live', 'sub_id' => 'sub_test1'])
        ->and(ZiiropaySubaccount::query()->pluck('sub_id', 'mode')->all())->toBe(['sandbox' => 'sub_sandbox', 'live' => 'sub_test1']);
});

test('live, an address that is not a real TRON address is never handed out', function () {
    $this->newAddress = 'FAKEB4MPLTLTSJMVWYC';

    openDepositScreen($this)->assertStatus(503);

    expect(UsdtDepositAddress::query()->count())->toBe(0);
});

test('the daily check finds when the sub-accounts hold less than customers own', function () {
    openDepositScreen($this);
    usdtArrived($this, 'hash-1', '25.00');
    checkForDeposit($this);
    $this->subBalances = ['sub_test1' => '10.000000'];

    $report = app(UsdtDepositService::class)->reconcile();

    expect($report['owed'])->toBe(25.0)
        ->and($report['provider_usdt'])->toBe(10.0)
        ->and($report['short_by'])->toBe(15.0)
        ->and($report['ok'])->toBeFalse();
    $this->artisan('usdt:reconcile')->assertFailed();
});

test('the daily check is quiet when the sub-accounts hold enough', function () {
    openDepositScreen($this);
    usdtArrived($this, 'hash-1', '25.00');
    checkForDeposit($this);
    $this->subBalances = ['sub_test1' => '25.000000'];

    expect(app(UsdtDepositService::class)->reconcile()['ok'])->toBeTrue();
    $this->artisan('usdt:reconcile')->expectsOutputToContain('USDT adds up')->assertSuccessful();
});

test('the daily check does not guess when a sub-account cannot be read', function () {
    openDepositScreen($this);
    $this->subBalances = ['sub_test1' => null];

    $report = app(UsdtDepositService::class)->reconcile();

    expect($report['provider_usdt'])->toBeNull()
        ->and($report['ok'])->toBeFalse();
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
    config(['services.usdt.fee_fixed' => 0.2, 'services.usdt.fee_percent' => 1.5]);
    openDepositScreen($this);
    usdtArrived($this, 'with-fee', '100.00');

    checkForDeposit($this)
        ->assertOk()
        ->assertJsonPath('deposits.0.amount', 100)
        ->assertJsonPath('deposits.0.credited_amount', 98.3);

    // 0.20 + 1.5% of 100 = 1.70
    expect(usdtOfUser($this->user))->toBe(98.3);
});

test('nothing but ZiiroPay is ever asked', function () {
    openDepositScreen($this);
    checkForDeposit($this)->assertOk();

    Http::assertNotSent(fn ($request) => ! str_contains($request->url(), 'ziiropay.test'));
});

test('the app is told which networks USDT can be sent on, TRON first', function () {
    openDepositScreen($this)->assertOk()
        ->assertJsonPath('network', 'TRC20')
        ->assertJsonPath('networks.*.code', ['TRC20', 'BEP20', 'SOL'])
        ->assertJsonPath('networks.1.label', 'BNB Smart Chain (BEP20)');
});

test('each network gets its own address, all in the one sub-account', function () {
    openDepositScreen($this)->assertOk()->assertJsonPath('address', USDT_ADDRESS);
    openNetwork($this, 'BEP20')->assertOk()->assertJsonPath('address', BSC_ADDRESS)->assertJsonPath('network', 'BEP20');
    openNetwork($this, 'SOL')->assertOk()->assertJsonPath('address', SOL_ADDRESS)->assertJsonPath('network_label', 'Solana (SPL)');
    openNetwork($this, 'BEP20')->assertOk()->assertJsonPath('address', BSC_ADDRESS);

    expect($this->subOpened)->toHaveCount(1)
        ->and(array_column($this->coinsAsked, 'chain'))->toBe(['tron', 'bsc', 'solana'])
        ->and(UsdtDepositAddress::query()->orderBy('id')->pluck('network', 'address')->all())->toBe([
            USDT_ADDRESS => 'TRC20', BSC_ADDRESS => 'BEP20', SOL_ADDRESS => 'SOL',
        ]);
});

test('the app gets each network\'s family, and every address the customer already has', function () {
    openDepositScreen($this);
    openNetwork($this, 'SOL')
        ->assertOk()
        ->assertJsonPath('networks.*.family', ['tron', 'bsc', 'solana'])
        ->assertJsonPath('addresses', ['TRC20' => USDT_ADDRESS, 'SOL' => SOL_ADDRESS]);
});

test('a network that is not offered is turned away', function () {
    openNetwork($this, 'POLYGON')->assertStatus(503);
    openNetwork($this, 'DOGE')->assertStatus(503);

    config(['services.usdt.networks' => 'TRC20,BEP20,SOL,POLYGON']);
    $this->chainAddresses['polygon'] = BSC_ADDRESS;
    expect(app()->make(UsdtDepositService::class)->addressFor($this->user, 'POLYGON')->address)->toBe(BSC_ADDRESS);
});

test('live, an address that is not real on its own network is never handed out', function () {
    $this->chainAddresses['bsc'] = USDT_ADDRESS; // a TRON address, not a BNB Smart Chain one

    openNetwork($this, 'BEP20')->assertStatus(503);

    expect(UsdtDepositAddress::query()->where('network', 'BEP20')->exists())->toBeFalse();
});

test('a deposit on Solana is credited once, with the Solana address, and says where it came from', function () {
    openDepositScreen($this);
    openNetwork($this, 'SOL');
    usdtArrived($this, 'oc_sol_1', '20.00', chain: 'SOLANA');

    coinWebhook($this, ['hash' => 'oc_sol_1', 'amount' => '20.00', 'chain' => 'solana', 'address' => SOL_ADDRESS])->assertOk();
    coinWebhook($this, ['hash' => 'oc_sol_1', 'amount' => '20.00', 'chain' => 'solana', 'address' => SOL_ADDRESS])->assertOk();

    $deposit = UsdtDeposit::query()->sole();
    expect(usdtOfUser($this->user))->toBe(20.0)
        ->and($deposit->depositAddress->network)->toBe('SOL')
        ->and(App\Models\Transaction::query()->where('type', 'add_money')->value('meta')['network'])->toBe('SOL');
    checkForDeposit($this)->assertJsonPath('deposits.0.network', 'SOL');
});

test('a deposit on a network the customer never opened still reaches their balance', function () {
    openDepositScreen($this);
    usdtArrived($this, 'oc_bsc_1', '15.00', chain: 'BSC');

    checkForDeposit($this)->assertOk();

    expect(usdtOfUser($this->user))->toBe(15.0);
});

function usdOfUser(User $user): float
{
    $wallets = app(WalletFlowService::class);

    return $wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD');
}

test('USDT is offered for the USD balance too, after bKash, and still cannot be booked as an intent', function () {
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/methods?currency=USD')
        ->assertOk()
        ->assertJsonFragment(['method_code' => 'USDT_TRC20', 'currency' => 'USD', 'wallet_credit_currency' => 'USD', 'entry_currency' => 'USDT']);

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/wallet/add-money/intent', ['method_code' => 'USDT_TRC20', 'amount' => 20, 'currency' => 'USD'])
        ->assertStatus(422);
});

test('USDT goes to the USDT balance until the customer picks USD', function () {
    openDepositScreen($this)->assertOk()->assertJsonPath('credit_currency', 'USDT');
    usdtArrived($this, 'to-usdt', '20.00');
    checkForDeposit($this);

    expect(usdtOfUser($this->user))->toBe(20.0)
        ->and(usdOfUser($this->user))->toBe(0.0);
});

test('picked USD, what arrives is added to the USD balance one to one, less the fee', function () {
    config(['services.usdt.fee_fixed' => 0.2, 'services.usdt.fee_percent' => 1.5]);
    openDepositScreen($this);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/credit-currency', ['currency' => 'USD'])
        ->assertOk()
        ->assertJsonPath('credit_currency', 'USD');

    usdtArrived($this, 'to-usd', '100.00', chain: 'BSC');
    checkForDeposit($this)->assertOk()
        ->assertJsonPath('deposits.0.credited_currency', 'USD')
        ->assertJsonPath('deposits.0.credited_amount', 98.3);

    expect(usdOfUser($this->user))->toBe(98.3)
        ->and(usdtOfUser($this->user))->toBe(0.0)
        ->and(App\Models\Transaction::query()->where('type', 'add_money')->value('currency'))->toBe('USD');
});

test('the choice covers every network, and only USDT or USD can be picked', function () {
    openNetwork($this, 'SOL');
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/credit-currency', ['currency' => 'usd', 'network' => 'SOL'])
        ->assertOk()->assertJsonPath('network', 'SOL')->assertJsonPath('credit_currency', 'USD');

    openDepositScreen($this)->assertJsonPath('credit_currency', 'USD');
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/credit-currency', ['currency' => 'GBP'])
        ->assertStatus(422);
});

test('when ZiiroPay took more than our fee, the customer pays the fee ZiiroPay took', function () {
    openDepositScreen($this);
    usdtArrived($this, 'ziiro-fee', '100.00', fee: '1.500000');

    checkForDeposit($this)->assertOk()->assertJsonPath('deposits.0.credited_amount', 98.5);

    expect(usdtOfUser($this->user))->toBe(98.5);
});

test('the fee ZiiroPay took is not charged on top of ours when ours already covers it', function () {
    config(['services.usdt.fee_fixed' => 0.2, 'services.usdt.fee_percent' => 1.5]);
    openDepositScreen($this);
    usdtArrived($this, 'small-ziiro-fee', '100.00', fee: '0.500000');

    checkForDeposit($this)->assertOk();

    // Ours, 0.20 + 1.5% = 1.70, already covers ZiiroPay's 0.50.
    expect(usdtOfUser($this->user))->toBe(98.3);
});

test('the daily check counts USDT that was added to USD balances', function () {
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/credit-currency', ['currency' => 'USD'])->assertOk();
    usdtArrived($this, 'as-usd', '25.00');
    checkForDeposit($this);
    $this->subBalances = ['sub_test1' => '10.000000'];

    $report = app(UsdtDepositService::class)->reconcile();

    expect($report['owed_usdt'])->toBe(0.0)
        ->and($report['owed_usd_from_usdt'])->toBe(25.0)
        ->and($report['owed'])->toBe(25.0)
        ->and($report['short_by'])->toBe(15.0)
        ->and($report['ok'])->toBeFalse();

    $this->subBalances = ['sub_test1' => '25.000000'];
    expect(app(UsdtDepositService::class)->reconcile()['ok'])->toBeTrue();
});

test('the app is told which coins can be received, and USDC is offered only where ZiiroPay runs it', function () {
    config(['services.usdt.networks' => 'TRC20,BEP20,SOL,POLYGON,ETHEREUM,ARBITRUM,BASE,OPTIMISM,AVALANCHE,PLASMA']);
    $this->chainAddresses['base'] = BSC_ADDRESS;

    openDepositScreen($this)->assertOk()
        ->assertJsonPath('coins.*.code', ['USDT', 'USDC'])
        ->assertJsonPath('networks.*.code', ['TRC20', 'BEP20', 'SOL', 'POLYGON', 'ETHEREUM', 'ARBITRUM', 'OPTIMISM', 'AVALANCHE', 'PLASMA'])
        ->assertJsonPath('credit_options', ['USDT', 'USD']);

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/usdt?coin=USDC&network=BASE')->assertOk()
        ->assertJsonPath('coin', 'USDC')
        ->assertJsonPath('networks.*.code', ['BEP20', 'SOL', 'POLYGON', 'ETHEREUM', 'ARBITRUM', 'BASE', 'OPTIMISM', 'AVALANCHE'])
        ->assertJsonPath('credits_currency', 'USD')
        ->assertJsonPath('credit_options', ['USD']);
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/usdt?coin=USDC&network=TRC20')->assertStatus(503);
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/usdt?coin=DAI&network=BEP20')->assertStatus(503);
});

test('a USDC address is its own, even where ZiiroPay gives USDT and USDC the same 0x address', function () {
    openNetwork($this, 'BEP20')->assertOk()->assertJsonPath('address', BSC_ADDRESS);
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/usdt?coin=USDC&network=BEP20')->assertOk()->assertJsonPath('address', BSC_ADDRESS);

    expect(UsdtDepositAddress::query()->where('network', 'BEP20')->pluck('coin')->sort()->values()->all())->toBe(['USDC', 'USDT'])
        ->and(array_column($this->coinsAsked, 'token'))->toBe(['USDT', 'USDC'])
        ->and($this->subOpened)->toHaveCount(1);
});

test('USDC that arrives goes to the USD balance one to one, whatever USDT is set to, less the fee', function () {
    config(['services.usdt.fee_fixed' => 0.2, 'services.usdt.fee_percent' => 1]);
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/usdt?coin=USDC&network=SOL')->assertOk();
    usdtArrived($this, 'usdc-1', '100.000000', token: 'USDC', chain: 'SOLANA');

    $response = $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/add-money/usdt/check', ['coin' => 'USDC', 'network' => 'SOL'])->assertOk();

    $deposit = UsdtDeposit::query()->sole();
    $wallets = app(WalletFlowService::class);
    expect($deposit->coin)->toBe('USDC')
        ->and($deposit->credited_currency)->toBe('USD')
        ->and((float) $deposit->credited_amount)->toBe(98.8)
        ->and($wallets->displayBalance($wallets->walletFor($this->user, 'USD'), 'USD'))->toBe(98.8)
        ->and(usdtOfUser($this->user))->toBe(0.0)
        ->and($response->json('deposits.0.coin'))->toBe('USDC')
        ->and($response->json('deposits.0.explorer_url'))->toBe('https://solscan.io/tx/usdc-1');
});

test('a USDC deposit the customer never opened an address for still reaches their USD balance', function () {
    openNetwork($this, 'SOL');
    usdtArrived($this, 'usdc-2', '40.000000', token: 'USDC', chain: 'SOLANA');

    checkForDeposit($this)->assertOk();

    expect(UsdtDeposit::query()->sole()->coin)->toBe('USDC')
        ->and(UsdtDeposit::query()->sole()->credited_currency)->toBe('USD');
});

test('the daily check holds USDC added to USD against the USDC in the sub-accounts', function () {
    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/usdt?coin=USDC&network=SOL');
    usdtArrived($this, 'usdc-3', '30.000000', token: 'USDC', chain: 'SOLANA');
    checkForDeposit($this);
    $this->subBalances = ['sub_test1' => '0.000000'];

    $report = app(UsdtDepositService::class)->reconcile();

    expect($report['owed'])->toBe(0.0)
        ->and($report['owed_usdc'])->toBe(30.0)
        ->and($report['provider_usdc'])->toBe(0.0)
        ->and($report['usdc_short_by'])->toBe(30.0)
        ->and($report['ok'])->toBeFalse();
});

test('the new networks are known by the names ZiiroPay uses for them', function () {
    expect(UsdtNetworks::forChain('ethereum'))->toBe('ETHEREUM')
        ->and(UsdtNetworks::forChain('ARBITRUM'))->toBe('ARBITRUM')
        ->and(UsdtNetworks::forChain('base'))->toBe('BASE')
        ->and(UsdtNetworks::forChain('Avalanche'))->toBe('AVALANCHE')
        ->and(UsdtNetworks::forChain('plasma'))->toBe('PLASMA')
        ->and(UsdtNetworks::isAddress('ETHEREUM', BSC_ADDRESS))->toBeTrue()
        ->and(UsdtNetworks::supports('BASE', 'USDT'))->toBeFalse()
        ->and(UsdtNetworks::supports('PLASMA', 'USDC'))->toBeFalse()
        ->and(UsdtNetworks::explorerUrl('TRC20', 'abc'))->toBe('https://tronscan.org/#/transaction/abc')
        ->and(UsdtNetworks::explorerUrl('SOL', 'oc_123'))->toBeNull();
});

test('on the USD balance it is offered as stablecoins, USDT and USDC; on the USDT balance as USDT alone', function () {
    $usd = collect($this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/methods?currency=USD')->assertOk()->json('methods'))
        ->firstWhere('method_code', 'USDT_TRC20');
    $usdt = collect($this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/add-money/methods?currency=USDT')->assertOk()->json('methods'))
        ->firstWhere('method_code', 'USDT_TRC20');

    expect($usd['method']['name'])->toBe('Stablecoins')
        ->and($usd['coins'])->toBe(['USDT', 'USDC'])
        ->and($usdt['method']['name'])->toBe('USDT')
        ->and($usdt['coins'])->toBe(['USDT']);
});
