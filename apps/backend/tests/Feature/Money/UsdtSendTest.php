<?php

use App\Models\Transaction;
use App\Models\UsdtWithdrawal;
use App\Models\User;
use App\Models\ZiiropaySubaccount;
use App\Services\UsdtSendService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Sending USDT out: the amount and fee leave the customer's USDT balance, ZiiroPay sends it from
 * their own sub-account, and nothing is paid back on a guess. Only a clear refusal pays back at
 * once; anything unclear waits for a person.
 */

const SEND_TO_TRON = 'TLa2f6VPqDgRE67v1736s7bJ8Ray5wYjU7';
const SEND_TO_EVM = '0x52908400098527886E0F7030069857D2E4169EE7';

beforeEach(function () {
    config([
        'services.ziiropay.public_key' => 'ziiro_test',
        'services.ziiropay.mode' => 'live',
        'services.ziiropay.base_url' => 'https://ziiropay.test/api',
        'services.ziiropay.webhook_token' => 'hook-z',
        'services.usdt.networks' => 'TRC20,BEP20,SOL,POLYGON,ETHEREUM,ARBITRUM,BASE,OPTIMISM,AVALANCHE,PLASMA',
        'services.usdt.send_enabled' => true,
        'services.usdt.send_min' => 10,
        'services.usdt.send_max' => 5000,
        'services.usdt.send_daily_max' => 10000,
        'services.usdt.send_review_above' => 1000,
        'services.usdt.send_fee_fixed' => 2.0,
        'services.usdt.send_fee_percent' => 0,
        'services.usdt.send_network_fees' => 'ETHEREUM:5',
    ]);
    $this->sent = [];
    $this->subBalance = '5000.000000';
    $this->sendAnswer = fn () => Http::response(['success' => true, 'message' => 'Transfer request submitted successfully.', 'data' => [
        'reference' => 'Ziirocoin-abc123', 'token' => 'USDT', 'amount' => '50.000000', 'fee' => '1.500000', 'total_debit' => '51.500000', 'status' => 'submitted',
    ]]);
    $this->history = [];
    Http::fake(function ($request) {
        $url = $request->url();
        if (str_contains($url, '/CreateSubAcct')) {
            return Http::response(['success' => true, 'data' => ['sub_id' => 'sub_new']]);
        }
        if (str_contains($url, '/Getsubdetails')) {
            return Http::response(['success' => true, 'data' => ['sub_id' => (string) $request['sub_id'], 'usdt_balance' => $this->subBalance, 'usdc_balance' => '0.000000', 'addresses' => []]]);
        }
        if (str_contains($url, '/SendCoins')) {
            $this->sent[] = $request->data();

            return ($this->sendAnswer)();
        }
        if (str_contains($url, '/GetSubHistory')) {
            return Http::response(['success' => true, 'data' => $this->history]);
        }

        return Http::response(['success' => false], 404);
    });
    $this->user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    ZiiropaySubaccount::query()->create(['user_id' => $this->user->id, 'mode' => 'live', 'sub_id' => 'sub_mine']);
    fundUsdt($this->user, 200);
});

function fundUsdt(User $user, float $amount): void
{
    $wallets = app(WalletFlowService::class);
    $wallets->record($user, $wallets->walletFor($user, 'USDT'), 'add_money', 'credit', $amount, 0, $amount, 'Test USDT', idempotencyKey: 'fund:'.$user->id.':'.$amount.':'.uniqid());
}

function usdtBalanceOf(User $user): float
{
    $wallets = app(WalletFlowService::class);

    return $wallets->displayBalance($wallets->walletFor($user, 'USDT'), 'USDT');
}

function sendUsdt($test, array $body = [])
{
    return $test->actingAs($test->user, 'sanctum')->postJson('/api/v1/wallet/usdt/send', $body + [
        'network' => 'TRC20', 'address' => SEND_TO_TRON, 'amount' => 50, 'pin' => '482915',
    ]);
}

test('the app is told what a send costs and allows, on the networks USDT can leave by', function () {
    $response = $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/wallet/usdt/send')->assertOk();

    $codes = collect($response->json('networks'))->pluck('code')->all();
    expect($response->json('available'))->toBeTrue()
        ->and($response->json('balance'))->toEqual(200)
        ->and($codes)->toContain('TRC20', 'ETHEREUM', 'PLASMA')
        ->and($codes)->not->toContain('BASE')
        ->and(collect($response->json('networks'))->firstWhere('code', 'ETHEREUM')['fee_extra'])->toEqual(5)
        ->and($response->json('limits.min'))->toEqual(10);
});

test('a send takes the amount and fee, and ZiiroPay sends the amount from the customer\'s own sub-account', function () {
    sendUsdt($this)->assertCreated()->assertJsonPath('send.status', 'sending')->assertJsonPath('send.fee', 2);

    $send = UsdtWithdrawal::query()->sole();
    expect(usdtBalanceOf($this->user))->toBe(148.0)
        ->and($send->status)->toBe(UsdtWithdrawal::SUBMITTED)
        ->and($send->provider_reference)->toBe('Ziirocoin-abc123')
        ->and((float) $send->provider_fee)->toBe(1.5)
        ->and($this->sent)->toHaveCount(1)
        ->and($this->sent[0])->toMatchArray(['sub_id' => 'sub_mine', 'token' => 'USDT', 'chain' => 'tron', 'amount' => '50.000000', 'to_address' => SEND_TO_TRON, 'mode' => 'live'])
        ->and(Transaction::query()->where('tx_ref', $send->transaction_ref)->value('status'))->toBe('pending');
});

test('ZiiroPay\'s webhook, under its own reference, finishes the send from the history, once', function () {
    sendUsdt($this)->assertCreated();
    // The webhook carries ZiiroPay's reference for the transfer, never the one SendCoins gave us.
    $hook = ['event' => 'coin.transfer.success', 'type' => 'debit', 'action' => 'send_usdt', 'reference' => 'ZP-transfer-77', 'hash' => '0xfeed', 'status' => 'success', 'currency' => 'USDT', 'amount' => '50.00'];
    $this->history = [['sub_id' => 'sub_mine', 'amount' => '50.000000', 'fee' => '1.500000', 'trx_type' => 'debit', 'status' => 'completed', 'details' => 'Sent USDT on TRON. Hash: 0xfeed', 'trx' => 'Ziirocoin-abc123']];

    $this->postJson('/api/v1/webhooks/ziiropay/hook-z', $hook)->assertOk();
    $this->postJson('/api/v1/webhooks/ziiropay/hook-z', $hook)->assertOk();

    $send = UsdtWithdrawal::query()->sole();
    expect($send->status)->toBe(UsdtWithdrawal::COMPLETED)
        ->and($send->tx_hash)->toBe('0xfeed')
        ->and(usdtBalanceOf($this->user))->toBe(148.0)
        ->and(Transaction::query()->where('tx_ref', $send->transaction_ref)->value('status'))->toBe('success')
        ->and(\App\Models\UserNotification::query()->where('user_id', $this->user->id)->where('title', 'USDT sent')->count())->toBe(1);
});

test('a send nobody heard of is finished from ZiiroPay\'s history', function () {
    sendUsdt($this)->assertCreated();
    $this->history = [['sub_id' => 'sub_mine', 'amount' => '50.000000', 'fee' => '1.500000', 'trx_type' => 'debit', 'status' => 'completed', 'details' => 'Sent USDT on TRON. Hash: abc999', 'trx' => 'Ziirocoin-abc123']];
    $this->travel(2)->minutes();

    $this->artisan('usdt:sends')->assertSuccessful();

    expect(UsdtWithdrawal::query()->sole()->status)->toBe(UsdtWithdrawal::COMPLETED)
        ->and(UsdtWithdrawal::query()->sole()->tx_hash)->toBe('abc999');
});

test('a webhook the history does not bear out moves nothing', function () {
    sendUsdt($this)->assertCreated();

    $this->postJson('/api/v1/webhooks/ziiropay/hook-z', ['event' => 'coin.transfer.success', 'type' => 'debit', 'reference' => 'Ziirocoin-abc123', 'status' => 'success'])->assertOk();

    expect(UsdtWithdrawal::query()->sole()->status)->toBe(UsdtWithdrawal::SUBMITTED)
        ->and(usdtBalanceOf($this->user))->toBe(148.0);
});

test('a clear refusal from ZiiroPay pays the customer back at once, fee and all', function () {
    $this->sendAnswer = fn () => Http::response(['success' => false, 'message' => 'Invalid address'], 422);

    sendUsdt($this)->assertCreated()->assertJsonPath('send.status', 'returned');

    $send = UsdtWithdrawal::query()->sole();
    expect($send->status)->toBe(UsdtWithdrawal::FAILED)
        ->and($send->hold_reason)->toContain('Invalid address')
        ->and(usdtBalanceOf($this->user))->toBe(200.0)
        ->and(Transaction::query()->where('tx_ref', $send->transaction_ref)->value('status'))->toBe('failed');
});

test('no clear answer from ZiiroPay keeps the money out and waits for a person', function () {
    $this->sendAnswer = fn () => Http::response('Bad gateway', 502);

    sendUsdt($this)->assertCreated()->assertJsonPath('send.status', 'checking');

    expect(UsdtWithdrawal::query()->sole()->status)->toBe(UsdtWithdrawal::REVIEW)
        ->and(usdtBalanceOf($this->user))->toBe(148.0);
});

test('a sub-account that holds too little waits for a person, and ZiiroPay is not asked', function () {
    $this->subBalance = '20.000000';

    sendUsdt($this)->assertCreated();

    expect(UsdtWithdrawal::query()->sole()->status)->toBe(UsdtWithdrawal::REVIEW)
        ->and(UsdtWithdrawal::query()->sole()->hold_reason)->toContain('holds 20.00 USDT')
        ->and($this->sent)->toBeEmpty();
});

test('a large send waits for a person, who sends it or pays it back, once', function () {
    fundUsdt($this->user, 2000);

    sendUsdt($this, ['amount' => 1500])->assertCreated()->assertJsonPath('send.status', 'checking');
    $send = UsdtWithdrawal::query()->sole();
    expect($send->status)->toBe(UsdtWithdrawal::REVIEW)->and($this->sent)->toBeEmpty();

    $sends = app(UsdtSendService::class);
    $sends->approve($send);
    expect($send->fresh()->status)->toBe(UsdtWithdrawal::SUBMITTED)->and($this->sent)->toHaveCount(1);
    expect(fn () => $sends->approve($send->fresh()))->toThrow(RuntimeException::class);

    $sends->payBack($send->fresh(), 'ZiiroPay dashboard shows it never left');
    expect(fn () => $sends->payBack($send->fresh(), 'again'))->toThrow(RuntimeException::class)
        ->and(usdtBalanceOf($this->user))->toBe(2200.0);
});

test('the fee is a fixed part, a share, and more on Ethereum', function () {
    config(['services.usdt.send_fee_percent' => 1]);
    $sends = app(UsdtSendService::class);

    expect($sends->feeFor('TRC20', 100))->toBe(3.0)
        ->and($sends->feeFor('ETHEREUM', 100))->toBe(8.0);

    sendUsdt($this, ['network' => 'ETHEREUM', 'address' => SEND_TO_EVM, 'amount' => 100])->assertCreated()->assertJsonPath('send.fee', 8);
    expect($this->sent[0]['chain'])->toBe('ethereum');
});

test('what cannot be sent is turned away before any money moves', function () {
    sendUsdt($this, ['address' => '0x1234'])->assertStatus(422)->assertJsonPath('message', 'That isn’t a TRON (TRC20) address. Check it and try again.');
    sendUsdt($this, ['network' => 'BASE', 'address' => SEND_TO_EVM])->assertStatus(422);
    sendUsdt($this, ['amount' => 5])->assertStatus(422);
    sendUsdt($this, ['amount' => 6000])->assertStatus(422);
    sendUsdt($this, ['amount' => 199])->assertStatus(422);
    sendUsdt($this, ['pin' => '000000'])->assertStatus(422);

    expect(UsdtWithdrawal::query()->count())->toBe(0)
        ->and(usdtBalanceOf($this->user))->toBe(200.0)
        ->and($this->sent)->toBeEmpty();
});

test('the customer cannot send to their own NyZen address', function () {
    \App\Models\UsdtDepositAddress::query()->create(['user_id' => $this->user->id, 'network' => 'TRC20', 'coin' => 'USDT', 'sub_id' => 'sub_mine', 'address' => SEND_TO_TRON, 'mode' => 'live']);

    sendUsdt($this)->assertStatus(422)->assertJsonPath('message', 'That’s your own NyZen address: the USDT is already yours.');
});

test('what one customer sends in a day is capped', function () {
    config(['services.usdt.send_daily_max' => 80]);

    sendUsdt($this)->assertCreated();
    sendUsdt($this)->assertStatus(422)->assertJsonPath('message', 'You can send 30 more USDT today.');
});

test('a customer who is not verified cannot send', function () {
    $this->user = User::factory()->create(['transaction_pin' => '482915']);
    fundUsdt($this->user, 100);

    sendUsdt($this)->assertForbidden();
    expect(UsdtWithdrawal::query()->count())->toBe(0);
});

test('the customer sees only their own sends', function () {
    sendUsdt($this)->assertCreated();
    $id = UsdtWithdrawal::query()->value('id');

    $this->actingAs($this->user, 'sanctum')->getJson("/api/v1/wallet/usdt/send/{$id}")->assertOk()->assertJsonPath('send.amount', 50);
    $this->actingAs(User::factory()->create(), 'sanctum')->getJson("/api/v1/wallet/usdt/send/{$id}")->assertNotFound();
});
