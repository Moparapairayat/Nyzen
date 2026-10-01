<?php

use App\Models\User;
use App\Models\VirtualCard;
use App\Services\StrowalletVirtualCardService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;

uses(RefreshDatabase::class);

/*
 * Funding a card spends wallet money once: the wallet pays before the card is funded, and gets
 * it back if the card provider refuses.
 */

beforeEach(function () {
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
        'balance' => 0,
    ]);
    $this->fundedOnCard = 0.0;
});

function usdBalance($test): float
{
    return $test->wallets->displayBalance($test->wallets->walletFor($test->user, 'USD'), 'USD');
}

test('money spent elsewhere while the card is being funded is not spent twice', function () {
    $test = $this;
    $test->spentElsewhere = 0.0;
    $this->mock(StrowalletVirtualCardService::class, function ($mock) use ($test) {
        $mock->shouldReceive('fundCard')->andReturnUsing(function ($cardId, $amount) use ($test) {
            $test->fundedOnCard += $amount;
            // Another request spends the same wallet money while the provider is working.
            try {
                $test->wallets->record($test->user, $test->wallets->walletFor($test->user, 'USD'), 'transfer', 'debit', 100, 0, -100);
                $test->spentElsewhere += 100;
            } catch (ValidationException) {
                // Refused: the wallet has already paid for the card.
            }

            return ['success' => true, 'response' => ['card_status' => 'active']];
        });
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 100, 'pin' => '482915']);

    expect($this->fundedOnCard + $this->spentElsewhere)->toBe(100.0)
        ->and(usdBalance($this))->toBe(0.0);
});

test('a card provider refusal gives the wallet its money back', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fundCard')->andThrow(new RuntimeException('Card provider is down.'));
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 40, 'pin' => '482915'])
        ->assertStatus(422);

    expect(usdBalance($this))->toBe(100.0);
});

test('a card cannot be funded with more than the wallet holds', function () {
    $test = $this;
    $this->mock(StrowalletVirtualCardService::class, function ($mock) use ($test) {
        $mock->shouldReceive('fundCard')->andReturnUsing(function ($cardId, $amount) use ($test) {
            $test->fundedOnCard += $amount;

            return ['success' => true];
        });
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 150, 'pin' => '482915'])
        ->assertStatus(422);

    expect($this->fundedOnCard)->toBe(0.0)
        ->and(usdBalance($this))->toBe(100.0);
});

test('a funded card shows the payment in the wallet and on the card', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('fundCard')->andReturn(['success' => true, 'response' => ['card_status' => 'active']]);
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 30, 'pin' => '482915'])
        ->assertOk();

    expect(usdBalance($this))->toBe(70.0)
        ->and((float) $this->card->fresh()->balance)->toBe(30.0);
});
