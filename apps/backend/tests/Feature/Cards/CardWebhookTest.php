<?php

use App\Models\User;
use App\Models\VirtualCard;
use App\Models\VirtualCardTransaction;
use App\Services\StrowalletVirtualCardService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Strowallet's card webhook is unsigned: it only prompts a fresh look at Strowallet, and money
 * goes back to a customer only once Strowallet itself confirms the failure, and only once.
 */

const CARD_HOOK = '/api/v1/webhooks/strowallet/hook-secret-123';

beforeEach(function () {
    // These cover the older StroWallet cards; ZiiroPay cards have their own tests.
    config(['services.cards.provider' => 'strowallet']);
    Http::preventStrayRequests();
    config(['services.strowallet.webhook_token' => 'hook-secret-123', 'services.strowallet.mode' => 'live']);
    $this->wallets = app(WalletFlowService::class);
    $this->user = User::factory()->identityVerified()->create();
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 100, 0, 100);

    $this->card = VirtualCard::query()->create([
        'user_id' => $this->user->id, 'name' => 'Everyday', 'holder_name' => 'Test Holder', 'provider' => 'strowallet',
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
    $this->postJson('/api/v1/webhooks/strowallet/wrong', ['event' => 'virtualcard.created.failed', 'cardId' => 'prov-card-9'])->assertNotFound();
});

test('a card Strowallet confirms it could not make is paid back in full, once', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andThrow(new RuntimeException('Strowallet fetch card details failed with HTTP 404: Card not found.'));
    });

    $hook = ['event' => 'virtualcard.created.failed', 'cardId' => 'prov-card-9', 'status' => 'failed'];
    $this->postJson(CARD_HOOK, $hook)->assertOk();
    $this->postJson(CARD_HOOK, $hook)->assertOk();

    expect(usdNow($this))->toBe(100.0)
        ->and($this->card->fresh()->status)->toBe('failed');
});

test('a reported failure is ignored while Strowallet still shows the card working', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_detail' => ['card_status' => 'active', 'balance' => 5]]]);
    });

    $this->postJson(CARD_HOOK, ['event' => 'virtualcard.created.failed', 'cardId' => 'prov-card-9'])->assertOk();

    expect(usdNow($this))->toBe(85.0);
});

test('a timeout while checking never pays anyone back', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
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

test('a top-up Strowallet failed is paid back with its fee, once its history agrees', function () {
    aTopUp($this, 20, 2.28);
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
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
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardTransactions')->andReturn(['success' => true, 'response' => ['card_transactions' => [
            ['id' => 't1', 'reference' => 'card_fund_ABC', 'amount' => '20', 'type' => 'credit', 'status' => 'success'],
        ]]]);
    });

    $this->postJson(CARD_HOOK, ['event' => 'virtualcard.topup.failed', 'reference' => 'card_fund_ABC'])->assertOk();

    expect(usdNow($this))->toBe(62.72);
});

test('a card that is ready is re-read from Strowallet and becomes active', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_detail' => [
            'card_status' => 'active', 'balance' => '5.00', 'last4' => '3351', 'card_number' => '4865533351', 'expiry' => '04/2029',
        ]]]);
        $mock->shouldReceive('fetchCardTransactions')->andReturn(['success' => true, 'response' => ['card_transactions' => []]]);
    });

    $this->postJson(CARD_HOOK, ['event' => 'virtualcard.created.complete', 'cardId' => 'prov-card-9', 'status' => 'active'])->assertOk();

    expect($this->card->fresh()->status)->toBe('active');
});
