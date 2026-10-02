<?php

use App\Models\User;
use App\Models\VirtualCard;
use App\Services\StrowalletVirtualCardService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Closing a card brings what's left on it back to the wallet first. A card that can't be emptied
 * stays open, so money is never stranded on a closed card.
 */

beforeEach(function () {
    // These cover the older StroWallet cards; ZiiroPay cards have their own tests.
    config(['services.cards.provider' => 'strowallet']);
    Http::preventStrayRequests();

    $this->user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    $this->wallets = app(WalletFlowService::class);
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 100, 0, 100);

    $this->card = VirtualCard::query()->create([
        'user_id' => $this->user->id,
        'name' => 'Everyday',
        'holder_name' => 'Test Holder',
        'provider' => 'strowallet',
        'provider_card_id' => 'prov-card-1',
        'status' => 'active',
        'currency' => 'USD',
        'balance' => 25,
    ]);
});

function walletUsd($test): float
{
    return $test->wallets->displayBalance($test->wallets->walletFor($test->user, 'USD'), 'USD');
}

function cancelCard($test)
{
    return $test->actingAs($test->user, 'sanctum')->postJson('/api/v1/virtual-card/cancel/'.$test->card->id, ['pin' => '482915']);
}

test('closing a card returns its balance to the wallet', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_detail' => ['balance' => 25, 'card_status' => 'active']]]);
        $mock->shouldReceive('withdrawFromCard')->once()->with('prov-card-1', 25.0)->andReturn(['success' => true, 'response' => ['balance' => 0]]);
        $mock->shouldReceive('terminateCard')->once()->andReturn(['success' => true]);
    });

    cancelCard($this)->assertOk();

    $card = $this->card->fresh();
    expect(walletUsd($this))->toBe(125.0)
        ->and($card->status)->toBe('canceled')
        ->and((float) $card->balance)->toBe(0.0)
        ->and($card->transactions()->where('type', 'withdraw')->count())->toBe(1);
});

test('a card whose balance cannot be moved stays open and nothing is lost', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_detail' => ['balance' => 25, 'card_status' => 'active']]]);
        $mock->shouldReceive('withdrawFromCard')->andThrow(new RuntimeException('Card provider is down.'));
        $mock->shouldNotReceive('terminateCard');
    });

    cancelCard($this)->assertStatus(422);

    expect(walletUsd($this))->toBe(100.0)
        ->and($this->card->fresh()->status)->toBe('active');
});

test('an empty card is closed without a withdrawal', function () {
    $this->card->update(['balance' => 0]);
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fetchCardDetails')->andReturn(['success' => true, 'response' => ['card_detail' => ['balance' => 0, 'card_status' => 'active']]]);
        $mock->shouldNotReceive('withdrawFromCard');
        $mock->shouldReceive('terminateCard')->once()->andReturn(['success' => true]);
    });

    cancelCard($this)->assertOk();

    expect($this->card->fresh()->status)->toBe('canceled')
        ->and(walletUsd($this))->toBe(100.0);
});
