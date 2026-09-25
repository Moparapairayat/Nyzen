<?php

use App\Models\User;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;

uses(RefreshDatabase::class);

/*
 * The guards against guessing and forging: PIN lockout, sign-in limits, the add-money webhook,
 * and send money without a PIN.
 */

beforeEach(function () {
    Http::fake();
});

test('five wrong PINs lock the PIN, even against the right one', function () {
    $user = User::factory()->create(['transaction_pin' => '482915']);
    RateLimiter::clear('transaction-pin:'.$user->id);

    foreach (range(1, TransactionPin::MAX_ATTEMPTS) as $attempt) {
        expect(fn () => TransactionPin::verify($user, '000000'))
            ->toThrow(Illuminate\Validation\ValidationException::class, 'Invalid transaction PIN');
    }

    expect(fn () => TransactionPin::verify($user, '482915'))
        ->toThrow(Illuminate\Validation\ValidationException::class, 'Too many wrong PINs');
});

test('the right PIN clears earlier mistakes', function () {
    $user = User::factory()->create(['transaction_pin' => '482915']);
    RateLimiter::clear('transaction-pin:'.$user->id);

    foreach (range(1, TransactionPin::MAX_ATTEMPTS - 1) as $attempt) {
        expect(fn () => TransactionPin::verify($user, '000000'))->toThrow(Illuminate\Validation\ValidationException::class);
    }
    TransactionPin::verify($user, '482915');

    expect(fn () => TransactionPin::verify($user, '000000'))
        ->toThrow(Illuminate\Validation\ValidationException::class, 'Invalid transaction PIN');
});

test('signing in is slowed down after repeated tries for the same account', function () {
    $statuses = [];
    foreach (range(1, 12) as $attempt) {
        $statuses[] = $this->postJson('/api/v1/auth/login', [
            'email' => 'victim@example.com',
            'password' => "guess-{$attempt}",
        ])->status();
    }

    expect(array_slice($statuses, 0, 10))->each->toBe(422)
        ->and($statuses[10])->toBe(429);
});

test('the add-money webhook stays shut without a secret', function () {
    config(['services.add_money.webhook_secret' => '']);

    $this->postJson('/api/v1/wallet/add-money/webhook', ['intent_id' => 'x', 'status' => 'CONFIRMED'])
        ->assertStatus(503);
});

test('the add-money webhook refuses a wrong secret', function () {
    config(['services.add_money.webhook_secret' => 'right-secret']);

    $this->withHeader('X-Webhook-Secret', 'wrong-secret')
        ->postJson('/api/v1/wallet/add-money/webhook', ['intent_id' => 'x', 'status' => 'CONFIRMED'])
        ->assertStatus(401);
});

test('send money needs the PIN; a "fingerprint said yes" flag is not enough', function () {
    $sender = User::factory()->create(['transaction_pin' => '482915', 'biometric_enabled' => true]);
    $recipient = User::factory()->create(['username' => 'recipient']);
    $wallets = app(WalletFlowService::class);
    $wallets->record($sender, $wallets->walletFor($sender, 'USD'), 'add_money', 'credit', 500, 0, 500);

    $this->actingAs($sender, 'sanctum')
        ->postJson('/api/v1/wallet/transfer', [
            'recipient' => '@recipient',
            'amount' => 10,
            'currency' => 'USD',
            'biometric_confirmed' => true,
        ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['pin']);

    expect($wallets->displayBalance($wallets->walletFor($recipient, 'USD'), 'USD'))->toBe(0.0);
});

test('nobody can credit their own wallet without paying', function () {
    $user = User::factory()->create(['transaction_pin' => '482915']);
    $wallets = app(WalletFlowService::class);

    $this->actingAs($user, 'sanctum')->postJson('/api/v1/transactions', [
        'type' => 'deposit', 'direction' => 'credit', 'amount' => 1000000, 'apply_to_wallet' => true,
    ])->assertStatus(405);
    $this->actingAs($user, 'sanctum')->postJson('/api/v1/wallet/top-up', ['amount' => 1000000])->assertNotFound();

    expect($wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD'))->toBe(0.0);
});

test('test money exists only on a developer machine', function () {
    $user = User::factory()->create();

    app()->detectEnvironment(fn () => 'production');
    $this->actingAs($user, 'sanctum')->postJson('/api/v1/wallet/dev/fund', ['amount' => 500])->assertNotFound();

    app()->detectEnvironment(fn () => 'testing');
    $this->actingAs($user, 'sanctum')->postJson('/api/v1/wallet/dev/fund', ['amount' => 500, 'currency' => 'USD'])->assertOk();
});
