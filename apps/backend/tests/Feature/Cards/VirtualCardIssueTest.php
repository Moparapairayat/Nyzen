<?php

use App\Models\KycSubmission;
use App\Models\User;
use App\Services\StrowalletVirtualCardService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function () {
    // These cover the older StroWallet cards; ZiiroPay cards have their own tests.
    config(['services.cards.provider' => 'strowallet']);
    Http::preventStrayRequests();

    $this->user = User::factory()->create();
    KycSubmission::create(['user_id' => $this->user->id, 'level' => 1, 'status' => 'approved']);

    $wallets = app(WalletFlowService::class);
    $wallets->record($this->user, $wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 100, 0, 100);

    // The owner is already a card holder at Strowallet (registering is tested on its own).
    $this->mock(App\Services\StrowalletCardholderService::class, function ($mock) {
        $mock->shouldReceive('ensureFor')->andReturn(new App\Models\StrowalletCardholder(['status' => 'registered']));
    });

    // The provider issues the card; its detail lookup is down, which the API tolerates.
    $this->networksOnOffer = ['visa', 'mastercard'];
    $this->networkSentToProvider = null;
    $test = $this;
    $this->mock(StrowalletVirtualCardService::class, function ($mock) use ($test) {
        $mock->shouldReceive('availableCardNetworks')->andReturnUsing(fn () => $test->networksOnOffer);
        $mock->shouldReceive('createVirtualCard')->andReturnUsing(function ($user, $holder, $amount, $network = null) use ($test) {
            $test->networkSentToProvider = $network;

            return [
                'success' => true,
                'response' => ['card_id' => 'prov-card-1', 'card_status' => 'active', 'reference' => 'ref-1'],
            ];
        });
        $mock->shouldReceive('fetchCardDetails')->andThrow(new RuntimeException('Provider unavailable.'));
    });
});

test('the chosen card design is kept and returned with the card', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Travel', 'theme' => 'signature'])
        ->assertCreated()
        ->assertJsonPath('card.theme', 'signature');

    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/virtual-card/list')
        ->assertOk()
        ->assertJsonPath('cards.0.theme', 'signature');
});

test('a card issued without a design gets the default one', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Everyday'])
        ->assertCreated()
        ->assertJsonPath('card.theme', 'nebula');
});

test('an unknown design is rejected', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Odd', 'theme' => 'rainbow'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('theme');
});

test('the card list says which networks can be ordered', function () {
    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/virtual-card/list')
        ->assertOk()
        ->assertJsonPath('available_networks', ['visa', 'mastercard']);
});

test('the chosen network is ordered from the provider and returned with the card', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Travel', 'network' => 'mastercard'])
        ->assertCreated()
        ->assertJsonPath('card.brand', 'mastercard');

    expect($this->networkSentToProvider)->toBe('mastercard');
});

test('without a choice the card is ordered on the default network', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Everyday'])
        ->assertCreated()
        ->assertJsonPath('card.brand', 'visa');

    expect($this->networkSentToProvider)->toBe('visa');
});

test('a network that is switched off cannot be ordered', function () {
    $this->networksOnOffer = ['visa'];

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Travel', 'network' => 'mastercard'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('network');

    expect($this->networkSentToProvider)->toBeNull();
});

test('the app cannot choose its own card fee', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Free', 'issue_fee' => 0, 'prefund_amount' => 5])
        ->assertCreated()
        ->assertJsonPath('charged.issue_fee', 10);

    $wallets = app(WalletFlowService::class);
    expect($wallets->displayBalance($wallets->walletFor($this->user, 'USD'), 'USD'))->toBe(85.0);
});

test('a card the provider refuses to issue costs nothing', function () {
    $this->mock(StrowalletVirtualCardService::class, function ($mock) {
        $mock->shouldReceive('availableCardNetworks')->andReturn(['visa']);
        $mock->shouldReceive('createVirtualCard')->andThrow(new RuntimeException('Issuing is paused.'));
    });

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Paused', 'prefund_amount' => 5])
        ->assertStatus(422);

    $wallets = app(WalletFlowService::class);
    expect($wallets->displayBalance($wallets->walletFor($this->user, 'USD'), 'USD'))->toBe(100.0);
});

test('a card cannot be ordered for more than the wallet holds', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/virtual-card/store', ['card_name' => 'Big', 'prefund_amount' => 95])
        ->assertStatus(422)
        ->assertJsonPath('errors.amount.0', 'Insufficient USD wallet balance for card issue and initial funding.');

    $wallets = app(WalletFlowService::class);
    expect($wallets->displayBalance($wallets->walletFor($this->user, 'USD'), 'USD'))->toBe(100.0)
        ->and($this->networkSentToProvider)->toBeNull();
});
