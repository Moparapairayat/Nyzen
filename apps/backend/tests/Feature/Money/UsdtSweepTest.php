<?php

use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\UsdtSweep;
use App\Models\UsdtWithdrawal;
use App\Models\User;
use App\Models\ZiiropaySubaccount;
use App\Services\UsdtDepositService;
use App\Services\UsdtSweepService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * NyZen's part of each sub-account (USDT added to USD balances, and deposit fees) moves to the
 * main ZiiroPay account, which pays for cards. What customers hold as USDT never moves.
 */

const MAIN_ACCOUNT = '0xeD74AFd700381224d23c148aD8c78094CdDEf684';

beforeEach(function () {
    config([
        'services.ziiropay.public_key' => 'ziiro_test',
        'services.ziiropay.mode' => 'live',
        'services.ziiropay.base_url' => 'https://ziiropay.test/api',
        'services.usdt.sweep_enabled' => true,
        'services.usdt.sweep_address' => MAIN_ACCOUNT,
        'services.usdt.sweep_network' => 'BEP20',
        'services.usdt.sweep_min' => 50,
        'services.usdt.provider_send_fee' => 1.5,
    ]);
    $this->held = ['sub_a' => '200.000000'];
    $this->moves = [];
    $this->history = [];
    $this->sendAnswer = fn () => Http::response(['success' => true, 'data' => ['reference' => 'Ziirocoin-sweep1', 'fee' => '1.500000', 'status' => 'submitted']]);
    Http::fake(function ($request) {
        $url = $request->url();
        if (str_contains($url, '/Getsubdetails')) {
            return Http::response(['success' => true, 'data' => ['sub_id' => (string) $request['sub_id'], 'usdt_balance' => $this->held[(string) $request['sub_id']] ?? '0', 'usdc_balance' => '0', 'addresses' => []]]);
        }
        if (str_contains($url, '/SendCoins')) {
            $this->moves[] = $request->data();

            return ($this->sendAnswer)();
        }
        if (str_contains($url, '/GetSubHistory')) {
            return Http::response(['success' => true, 'data' => $this->history]);
        }

        return Http::response(['success' => false], 404);
    });
    $this->user = User::factory()->create();
    $this->sub = ZiiropaySubaccount::query()->create(['user_id' => $this->user->id, 'mode' => 'live', 'sub_id' => 'sub_a']);
});

function holdUsdt(User $user, float $amount): void
{
    $wallets = app(WalletFlowService::class);
    $wallets->record($user, $wallets->walletFor($user, 'USDT'), 'add_money', 'credit', $amount, 0, $amount, 'Test', idempotencyKey: 'hold:'.uniqid());
}

test('only what the customer does not hold as USDT moves, less ZiiroPay\'s fee for moving it', function () {
    holdUsdt($this->user, 30);

    expect(app(UsdtSweepService::class)->run())->toBe(1);

    expect($this->moves)->toHaveCount(1)
        ->and($this->moves[0])->toMatchArray(['sub_id' => 'sub_a', 'token' => 'USDT', 'chain' => 'bsc', 'amount' => '168.500000', 'to_address' => MAIN_ACCOUNT])
        ->and(UsdtSweep::query()->sole()->status)->toBe(UsdtSweep::SUBMITTED)
        ->and((float) UsdtSweep::query()->sole()->amount)->toBe(168.5);
});

test('a sub-account holding only the customer\'s own USDT is never touched', function () {
    holdUsdt($this->user, 200);

    expect(app(UsdtSweepService::class)->run())->toBe(0)
        ->and($this->moves)->toBeEmpty();
});

test('sends and deposits still owed to the customer stay too', function () {
    holdUsdt($this->user, 30);
    UsdtWithdrawal::query()->create(['user_id' => $this->user->id, 'network' => 'TRC20', 'to_address' => 'T'.str_repeat('a', 33), 'amount' => 100, 'fee' => 2, 'status' => UsdtWithdrawal::REVIEW, 'sub_id' => 'sub_a']);
    $address = UsdtDepositAddress::query()->create(['user_id' => $this->user->id, 'network' => 'TRC20', 'coin' => 'USDT', 'sub_id' => 'sub_x', 'address' => 'Tdep', 'mode' => 'live']);
    UsdtDeposit::query()->create(['user_id' => $this->user->id, 'usdt_deposit_address_id' => $address->id, 'coin' => 'USDT', 'tx_hash' => 'held-1', 'amount' => 10, 'status' => UsdtDeposit::HELD]);
    $this->travel(2)->hours();

    // 200 held: 30 balance, 101.5 for the send with ZiiroPay's fee, 10 waiting, 1.5 to move it.
    expect(app(UsdtSweepService::class)->movable($this->sub)['movable'])->toBe(57.0);
});

test('a sub-account with a deposit in the last hour is left alone', function () {
    $address = UsdtDepositAddress::query()->create(['user_id' => $this->user->id, 'network' => 'TRC20', 'coin' => 'USDT', 'sub_id' => 'sub_x', 'address' => 'Tdep', 'mode' => 'live']);
    UsdtDeposit::query()->create(['user_id' => $this->user->id, 'usdt_deposit_address_id' => $address->id, 'coin' => 'USDT', 'tx_hash' => 'new-1', 'amount' => 100, 'status' => UsdtDeposit::CREDITED, 'credited_currency' => 'USD', 'credited_amount' => 100]);

    expect(app(UsdtSweepService::class)->run())->toBe(0)->and($this->moves)->toBeEmpty();

    $this->travel(61)->minutes();
    expect(app(UsdtSweepService::class)->run())->toBe(1);
});

test('less than the least worth moving waits', function () {
    holdUsdt($this->user, 160);

    expect(app(UsdtSweepService::class)->run())->toBe(0)->and($this->moves)->toBeEmpty();
});

test('nothing moves while it is off or without a real main address', function () {
    config(['services.usdt.sweep_enabled' => false]);
    expect(app(UsdtSweepService::class)->run())->toBe(0);

    config(['services.usdt.sweep_enabled' => true, 'services.usdt.sweep_address' => 'not-an-address']);
    expect(app(UsdtSweepService::class)->run())->toBe(0)->and($this->moves)->toBeEmpty();
});

test('a refusal is kept as failed, and the next run reads the balance afresh', function () {
    $this->sendAnswer = fn () => Http::response(['success' => false, 'message' => 'Insufficient balance'], 422);

    app(UsdtSweepService::class)->run();

    expect(UsdtSweep::query()->sole()->status)->toBe(UsdtSweep::FAILED)
        ->and(UsdtSweep::query()->sole()->failure_reason)->toContain('Insufficient balance');
});

test('a move is finished from ZiiroPay\'s history, with its hash', function () {
    app(UsdtSweepService::class)->run();
    $this->history = [['sub_id' => 'sub_a', 'amount' => '198.500000', 'fee' => '1.500000', 'trx_type' => 'debit', 'status' => 'completed', 'details' => 'Sent USDT on BSC. Hash: 0xmoved', 'trx' => 'Ziirocoin-sweep1']];

    $this->artisan('usdt:sweep')->assertSuccessful();

    expect(UsdtSweep::query()->first()->status)->toBe(UsdtSweep::COMPLETED)
        ->and(UsdtSweep::query()->first()->tx_hash)->toBe('0xmoved');
});

test('the daily check counts what was moved, so it isn\'t taken for a shortfall', function () {
    $address = UsdtDepositAddress::query()->create(['user_id' => $this->user->id, 'network' => 'TRC20', 'coin' => 'USDT', 'sub_id' => 'sub_a', 'address' => 'Tdep', 'mode' => 'live']);
    UsdtDeposit::query()->create(['user_id' => $this->user->id, 'usdt_deposit_address_id' => $address->id, 'coin' => 'USDT', 'tx_hash' => 'old-1', 'amount' => 200, 'status' => UsdtDeposit::CREDITED, 'credited_currency' => 'USD', 'credited_amount' => 197]);
    $this->travel(2)->hours();
    app(UsdtSweepService::class)->run();
    // ZiiroPay took the move and its fee out of the sub-account.
    $this->held['sub_a'] = '0.000000';

    $report = app(UsdtDepositService::class)->reconcile();

    expect($report['moved_to_main'])->toBe(200.0)
        ->and($report['owed_usd_from_usdt'])->toBe(0.0)
        ->and($report['short_by'])->toBe(0.0);
});
