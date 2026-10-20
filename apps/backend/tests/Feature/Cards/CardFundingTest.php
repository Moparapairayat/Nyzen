<?php

use App\Models\User;
use App\Models\VirtualCard;
use App\Services\WalletFlowService;
use App\Services\ZiiropayCardService;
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
    // These follow the money without the funding fee; the fee has its own test below.
    config(['services.cards.fund_fee_fixed' => 0, 'services.cards.fund_fee_percent' => 0]);

    $this->user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    $this->wallets = app(WalletFlowService::class);
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 100, 0, 100);

    $this->card = VirtualCard::query()->create([
        'user_id' => $this->user->id,
        'name' => 'Everyday',
        'holder_name' => 'Test Holder',
        'provider' => 'ziiropay',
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
    $this->mock(ZiiropayCardService::class, function ($mock) use ($test) {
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
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fundCard')->andThrow(new RuntimeException('Card provider is down.'));
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 40, 'pin' => '482915'])
        ->assertStatus(422);

    expect(usdBalance($this))->toBe(100.0);
});

test('a card cannot be funded with more than the wallet holds', function () {
    $test = $this;
    $this->mock(ZiiropayCardService::class, function ($mock) use ($test) {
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
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fundCard')->andReturn(['success' => true, 'response' => ['card_status' => 'active']]);
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 30, 'pin' => '482915'])
        ->assertOk();

    expect(usdBalance($this))->toBe(70.0)
        ->and((float) $this->card->fresh()->balance)->toBe(30.0);
});

test('a card can be funded from the USDT balance, loaded as dollars', function () {
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USDT'), 'add_money', 'credit', 50, 0, 50);
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fundCard')->once()->with('prov-card-1', 30.0)->andReturn(['success' => true, 'response' => ['balance' => 30]]);
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 30, 'pin' => '482915', 'source_currency' => 'USDT'])
        ->assertOk();

    $ledger = app(App\Services\Ledger\LedgerService::class);
    expect($this->wallets->displayBalance($this->wallets->walletFor($this->user, 'USDT'), 'USDT'))->toBe(20.0)
        ->and(usdBalance($this))->toBe(100.0)
        ->and($ledger->system(App\Services\Ledger\LedgerService::PURPOSE_CARD_FLOAT, 'USDT')->fresh()->balance()->toDecimal())->toBe('0.00')
        ->and((float) $this->card->fresh()->balance)->toBe(30.0);
});

test('a USDT card top-up the provider refuses goes back to the USDT balance', function () {
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USDT'), 'add_money', 'credit', 50, 0, 50);
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fundCard')->andThrow(new RuntimeException('Card provider is down.'));
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 30, 'pin' => '482915', 'source_currency' => 'USDT'])
        ->assertStatus(422);

    expect($this->wallets->displayBalance($this->wallets->walletFor($this->user, 'USDT'), 'USDT'))->toBe(50.0);
});

test('a top-up charges the provider funding fee on top, and the card still gets the whole amount', function () {
    config(['services.cards.fund_fee_fixed' => 1.90, 'services.cards.fund_fee_percent' => 1.9]);
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fundCard')->once()->with('prov-card-1', 50.0)->andReturn(['success' => true, 'response' => ['balance' => 50]]);
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 50, 'pin' => '482915'])
        ->assertOk();

    // 1.90 + 1.9% of 50 = 2.85
    expect(usdBalance($this))->toBe(47.15)
        ->and((float) $this->card->fresh()->balance)->toBe(50.0)
        ->and(app(App\Services\Ledger\LedgerService::class)->system(App\Services\Ledger\LedgerService::PURPOSE_FEES, 'USD')->fresh()->balance()->toDecimal())->toBe('2.85');
});

test('a refused top-up gives back the fee too', function () {
    config(['services.cards.fund_fee_fixed' => 1.90, 'services.cards.fund_fee_percent' => 1.9]);
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('fundCard')->andThrow(new RuntimeException('Card provider is down.'));
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 50, 'pin' => '482915'])
        ->assertStatus(422);

    expect(usdBalance($this))->toBe(100.0);
});

test('live, a top-up our ZiiroPay account cannot cover is turned away before the customer pays', function () {
    config(['services.ziiropay.mode' => 'live', 'services.ziiropay.public_key' => 'ziiro_test']);
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('isSandbox')->andReturn(false);
        $mock->shouldReceive('accountBalance')->andReturn(10.0);
        $mock->shouldNotReceive('fundCard');
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 40, 'pin' => '482915'])
        ->assertStatus(422)
        ->assertJsonPath('errors.amount.0', 'Card services are busy right now. Nothing has left your wallet. Please try again in a little while.');

    expect(usdBalance($this))->toBe(100.0);
});

test('live, a top-up goes ahead when ZiiroPay\'s balance can\'t be read: its own refusal still pays back', function () {
    config(['services.ziiropay.mode' => 'live', 'services.ziiropay.public_key' => 'ziiro_test']);
    $this->mock(ZiiropayCardService::class, function ($mock) {
        $mock->shouldReceive('isSandbox')->andReturn(false);
        $mock->shouldReceive('accountBalance')->andReturn(null);
        $mock->shouldReceive('fundCard')->once()->andThrow(new RuntimeException('Card provider is down.'));
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/add/fund/'.$this->card->id, ['amount' => 40, 'pin' => '482915'])
        ->assertStatus(422);

    expect(usdBalance($this))->toBe(100.0);
});
