<?php

use App\Models\User;
use App\Models\VirtualCard;
use App\Models\VirtualCardTransaction;
use App\Services\WalletFlowService;
use App\Services\ZiiropayCardService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * ZiiroPay's card webhook is unsigned: it only prompts a fresh look at ZiiroPay, and money
 * goes back to a customer only once ZiiroPay itself confirms the failure, and only once.
 */

const CARD_HOOK = '/api/v1/webhooks/ziiropay/hook-secret-123';

beforeEach(function () {
    Http::preventStrayRequests();
    config(['services.ziiropay.webhook_token' => 'hook-secret-123', 'services.ziiropay.mode' => 'live']);
    $this->wallets = app(WalletFlowService::class);
    $this->user = User::factory()->identityVerified()->create();
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 100, 0, 100);

    $this->card = VirtualCard::query()->create([
        'user_id' => $this->user->id, 'name' => 'Everyday', 'holder_name' => 'Test Holder', 'provider' => 'ziiropay',
        'provider_card_id' => 'prov-card-9', 'status' => 'processing', 'currency' => 'USD', 'balance' => 5,
        'meta' => ['provider_reference' => 'CARD_CREATE_1'],
    ]);
    // What ordering the card cost: the issue fee and the first funding.
    foreach ([['virtual_card_issue', 10], ['virtual_card_fund', 5]] as [$type, $amount]) {
        $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), $type, 'debit', $amount, 0, -$amount, 'Card order', ['card_id' => $this->card->id]);
    }
});

function usdNow($test): float
{
    return $test->wallets->displayBalance($test->wallets->walletFor($test->user, 'USD'), 'USD');
}

test('a webhook without the secret is turned away', function () {
    $this->postJson('/api/v1/webhooks/ziiropay/wrong', ['event' => 'virtualcard.created.failed', 'cardId' => 'prov-card-9'])->assertNotFound();
});

test('a card ZiiroPay confirms it could not make is paid back in full, once', function () {
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andThrow(new RuntimeException('ZiiroPay fetch card details failed with HTTP 404: Card not found.'));
    });

    $hook = ['event' => 'virtualcard.created.failed', 'cardId' => 'prov-card-9', 'status' => 'failed'];
    $this->postJson(CARD_HOOK, $hook)->assertOk();
    $this->postJson(CARD_HOOK, $hook)->assertOk();

    expect(usdNow($this))->toBe(100.0)
        ->and($this->card->fresh()->status)->toBe('failed');
});

test('a reported failure is ignored while ZiiroPay still shows the card working', function () {
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_detail' => ['card_status' => 'active', 'balance' => 5]]]);
    });

    $this->postJson(CARD_HOOK, ['event' => 'virtualcard.created.failed', 'cardId' => 'prov-card-9'])->assertOk();

    expect(usdNow($this))->toBe(85.0);
});

test('a timeout while checking never pays anyone back', function () {
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andThrow(new RuntimeException('cURL error 28: timed out'));
    });

    $this->postJson(CARD_HOOK, ['event' => 'virtualcard.created.failed', 'cardId' => 'prov-card-9'])->assertOk();

    expect(usdNow($this))->toBe(85.0);
});

function aTopUp($test, float $amount, float $fee): VirtualCardTransaction
{
    $paid = $test->wallets->record($test->user, $test->wallets->walletFor($test->user, 'USD'), 'virtual_card_fund', 'debit', $amount, $fee, -($amount + $fee), 'Top-up', ['card_id' => $test->card->id]);
    $test->card->update(['balance' => (float) $test->card->balance + $amount, 'status' => 'active']);

    return VirtualCardTransaction::query()->create([
        'virtual_card_id' => $test->card->id, 'user_id' => $test->user->id, 'transaction_id' => $paid->tx_ref,
        'provider_ref' => 'card_fund_ABC', 'type' => 'top_up', 'direction' => 'credit', 'amount' => $amount,
        'currency' => 'USD', 'merchant' => 'Wallet Top-up', 'status' => 'completed', 'posted_at' => now(),
    ]);
}

test('a top-up ZiiroPay failed is paid back with its fee, once its history agrees', function () {
    aTopUp($this, 20, 2.28);
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardTransactions')->andReturn(['success' => true, 'response' => ['card_transactions' => [
            ['id' => 't1', 'reference' => 'card_fund_ABC', 'amount' => '20', 'type' => 'credit', 'status' => 'failed'],
        ]]]);
    });

    $hook = ['event' => 'virtualcard.topup.failed', 'reference' => 'card_fund_ABC', 'status' => 'failed', 'amount' => 20];
    $this->postJson(CARD_HOOK, $hook)->assertOk();
    $this->postJson(CARD_HOOK, $hook)->assertOk();

    expect(usdNow($this))->toBe(85.0)
        ->and((float) $this->card->fresh()->balance)->toBe(5.0);
});

test('a top-up the history shows as done is never paid back', function () {
    aTopUp($this, 20, 2.28);
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardTransactions')->andReturn(['success' => true, 'response' => ['card_transactions' => [
            ['id' => 't1', 'reference' => 'card_fund_ABC', 'amount' => '20', 'type' => 'credit', 'status' => 'success'],
        ]]]);
    });

    $this->postJson(CARD_HOOK, ['event' => 'virtualcard.topup.failed', 'reference' => 'card_fund_ABC'])->assertOk();

    expect(usdNow($this))->toBe(62.72);
});

test('a card that is ready is re-read from ZiiroPay and becomes active', function () {
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_detail' => [
            'card_status' => 'active', 'balance' => '5.00', 'last4' => '3351', 'card_number' => '4865533351', 'expiry' => '04/2029',
        ]]]);
        $mock->shouldReceive('fetchCardTransactions')->andReturn(['success' => true, 'response' => ['card_transactions' => []]]);
    });

    $this->postJson(CARD_HOOK, ['event' => 'virtualcard.created.complete', 'cardId' => 'prov-card-9', 'status' => 'active'])->assertOk();

    expect($this->card->fresh()->status)->toBe('active');
});

/** ZiiroPay mocked for a card in a given state, its history empty. */
function ziiroShowsCard($test, string $status, float $balance): void
{
    $mock = Mockery::mock(ZiiropayCardService::class);
    $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_detail' => ['card_status' => $status, 'balance' => $balance, 'last4' => '5976']]]);
    $mock->shouldReceive('fetchCardTransactions')->andReturn(['success' => true, 'response' => []]);
    $mock->shouldReceive('isSandbox')->andReturn(false);
    app()->instance(ZiiropayCardService::class, $mock);
}

function notificationsOfType($test, string $type): int
{
    return App\Models\UserNotification::query()->where('user_id', $test->user->id)->get()
        ->filter(fn ($row) => data_get($row->meta, 'type') === $type)->count();
}

test('a card ZiiroPay closes gives back what ZiiroPay says was on it, not our last reading', function () {
    $this->card->update(['status' => 'active', 'balance' => 5]);
    ziiroShowsCard($this, 'terminated', 0);

    $this->postJson(CARD_HOOK, [
        'event' => 'virtualcard.transaction.declined.terminated', 'cardId' => 'prov-card-9',
        'status' => 'success', 'balanceBeforeTermination' => 3.5,
    ])->assertOk();

    expect(usdNow($this))->toBe(88.5)
        ->and($this->card->fresh()->status)->toBe('canceled')
        ->and(data_get($this->card->fresh()->meta, 'balance_returned'))->toBe(3.5);
});

test('a closed card is never paid back more than it was known to hold, whatever the webhook says', function () {
    $this->card->update(['status' => 'active', 'balance' => 5]);
    ziiroShowsCard($this, 'terminated', 0);
    $before = usdNow($this);

    $this->postJson(CARD_HOOK, [
        'event' => 'virtualcard.transaction.declined.terminated', 'cardId' => 'prov-card-9',
        'status' => 'success', 'balanceBeforeTermination' => 5000,
    ])->assertOk();

    expect(usdNow($this))->toBe($before + 5.0)
        ->and((float) data_get($this->card->fresh()->meta, 'balance_returned'))->toBe(5.0);
});

test('"your card is ready" is told once, however often ZiiroPay says so', function () {
    ziiroShowsCard($this, 'active', 5);
    $hook = ['event' => 'virtualcard.created.complete', 'cardId' => 'prov-card-9', 'status' => 'active', 'reference' => 'CARD_CREATE_1'];

    $this->postJson(CARD_HOOK, $hook)->assertOk();
    $this->postJson(CARD_HOOK, $hook)->assertOk();
    app(App\Http\Controllers\Api\VirtualCardController::class)->settleNewCard($this->card->fresh(), app(ZiiropayCardService::class));

    expect(notificationsOfType($this, 'virtual_card_ready'))->toBe(1);
});

test('a card ordered before it had an ID gets it from the webhook', function () {
    $this->card->update(['provider_card_id' => null, 'status' => 'pending']);
    ziiroShowsCard($this, 'active', 5);

    $this->postJson(CARD_HOOK, [
        'event' => 'virtualcard.created.complete', 'cardId' => 'e2a896c0-new', 'lastFour' => '5976',
        'status' => 'active', 'reference' => 'CARD_CREATE_1',
    ])->assertOk()->assertJsonPath('matched', true);

    $card = $this->card->fresh();
    expect($card->provider_card_id)->toBe('e2a896c0-new')
        ->and($card->status)->toBe('active')
        ->and(usdNow($this))->toBe(85.0);
});

test('a card still without an ID is left waiting, not paid back', function () {
    $this->card->forceFill(['provider_card_id' => null, 'status' => 'pending', 'created_at' => now()->subHours(2)])->save();
    $this->mock(ZiiropayCardService::class, fn ($mock) => $mock->shouldNotReceive('fetchCardDetails'));

    app(App\Http\Controllers\Api\VirtualCardController::class)->settleNewCard($this->card->fresh(), app(ZiiropayCardService::class));

    expect($this->card->fresh()->status)->toBe('pending')
        ->and(usdNow($this))->toBe(85.0)
        ->and(data_get($this->card->fresh()->meta, 'missing_id_reported_at'))->not->toBeNull();
});

test('a cross-border fee shows on the card as a fee and is told, once', function () {
    $this->card->update(['status' => 'active', 'last4' => '5976']);
    ziiroShowsCard($this, 'active', 4.46);
    $hook = [
        'id' => '13108c63-42b9-46789abc', 'event' => 'virtualcard.crossborder.fee', 'date' => '2026-10-17T23:08:38Z',
        'amount' => '0.54', 'fee' => '0.54', 'cardId' => 'prov-card-9', 'status' => 'complete',
        'narrative' => 'Cross-border fee on virtual card', 'reference' => 'IIDSABQC',
    ];

    $this->postJson(CARD_HOOK, $hook)->assertOk();
    $this->postJson(CARD_HOOK, $hook)->assertOk();

    $fees = VirtualCardTransaction::query()->where('virtual_card_id', $this->card->id)->where('type', 'fee')->get();
    expect($fees)->toHaveCount(1)
        ->and((float) $fees->first()->amount)->toBe(0.54)
        ->and($fees->first()->direction)->toBe('debit')
        ->and(notificationsOfType($this, 'virtual_card_crossborder_fee'))->toBe(1)
        ->and((float) $this->card->fresh()->balance)->toBe(4.46);
});

test('a webhook is taken only from the address ZiiroPay sends from', function () {
    config(['services.ziiropay.webhook_ips' => '67.223.118.202']);
    $ping = ['event' => 'ping'];

    $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.9'])->postJson(CARD_HOOK, $ping)->assertNotFound();
    $this->withServerVariables(['REMOTE_ADDR' => '67.223.118.202'])->postJson(CARD_HOOK, $ping)->assertOk();
});
