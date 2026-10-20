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
    $user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    RateLimiter::clear('transaction-pin:'.$user->id);

    foreach (range(1, TransactionPin::MAX_ATTEMPTS) as $attempt) {
        expect(fn () => TransactionPin::verify($user, '000000'))
            ->toThrow(Illuminate\Validation\ValidationException::class, 'Invalid transaction PIN');
    }

    expect(fn () => TransactionPin::verify($user, '482915'))
        ->toThrow(Illuminate\Validation\ValidationException::class, 'Too many wrong PINs');
});

test('the right PIN clears earlier mistakes', function () {
    $user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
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
        $statuses[] = $this->postJson('/api/v1/auth/login/start', [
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

test('the add-money webhook credits only what the top-up was for, and never a bKash top-up', function () {
    config(['services.add_money.webhook_secret' => 'right-secret']);
    $user = User::factory()->create();
    $intent = fn (array $meta) => App\Models\AddMoneyIntent::query()->create([
        'intent_id' => 'INT-'.uniqid(), 'user_id' => $user->id, 'method_code' => 'TEST', 'currency' => 'USD',
        'amount' => 20, 'status' => 'PENDING', 'meta' => $meta,
    ]);
    $hook = fn (App\Models\AddMoneyIntent $row, array $extra = []) => $this->withHeader('X-Webhook-Secret', 'right-secret')
        ->postJson('/api/v1/wallet/add-money/webhook', ['intent_id' => $row->intent_id, 'status' => 'CONFIRMED'] + $extra);
    $wallets = app(WalletFlowService::class);

    $hook($intent(['gateway' => 'bkash_pgw']))->assertStatus(409);
    $hook($intent([]), ['amount' => 5000])->assertUnprocessable();
    expect($wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD'))->toBe(0.0);

    $hook($intent([]), ['amount' => 20])->assertOk();
    expect($wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD'))->toBe(20.0);
});

test('send money needs the PIN; a "fingerprint said yes" flag is not enough', function () {
    $sender = User::factory()->identityVerified()->create(['transaction_pin' => '482915', 'biometric_enabled' => true]);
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
    $user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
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

test('if the recipient cannot be credited, the sender is not charged', function () {
    $sender = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    User::factory()->create(['username' => 'payee']);
    $wallets = app(WalletFlowService::class);
    $wallets->record($sender, $wallets->walletFor($sender, 'USD'), 'add_money', 'credit', 100, 0, 100);

    // The credit to the recipient fails after the sender's debit has been written.
    $failing = new class(app(App\Services\WalletCurrencyService::class), app(App\Services\UserNotificationService::class), app(App\Services\TransactionDomainSyncService::class), app(App\Services\Ledger\LedgerService::class)) extends WalletFlowService
    {
        public function record(...$args): App\Models\Transaction
        {
            if ($args[2] === 'transfer_receive') {
                throw new RuntimeException('Credit failed.');
            }

            return parent::record(...$args);
        }
    };
    $this->instance(WalletFlowService::class, $failing);

    $this->actingAs($sender, 'sanctum')
        ->postJson('/api/v1/wallet/transfer', [
            'recipient' => '@payee', 'amount' => 30, 'currency' => 'USD', 'pin' => '482915', 'safety_confirmed' => true,
        ])
        ->assertServerError();

    expect($wallets->displayBalance($wallets->walletFor($sender, 'USD'), 'USD'))->toBe(100.0)
        ->and(App\Models\Transaction::query()->where('type', 'transfer')->count())->toBe(0);
});

test('one payment reported several times is credited once', function () {
    $user = User::factory()->create();
    $wallets = app(WalletFlowService::class);

    // The bKash callback and the app's confirm can both arrive for the same top-up, more than once.
    foreach (range(1, 3) as $report) {
        $wallets->record($user, $wallets->walletFor($user, 'USD'), 'add_money', 'credit', 25, 0, 25, idempotencyKey: 'add-money:INT-1');
    }

    expect($wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD'))->toBe(25.0)
        ->and(App\Models\Transaction::query()->where('user_id', $user->id)->count())->toBe(1);
});

test('without a card processor, card top-ups are not offered and cannot be confirmed on a server', function () {
    $user = User::factory()->create();
    $intent = App\Models\AddMoneyIntent::query()->create([
        'intent_id' => 'INT-MOCK-1',
        'user_id' => $user->id,
        'method_code' => 'CARD_GATEWAY',
        'amount' => 50,
        'currency' => 'USD',
        'status' => 'PENDING',
        'meta' => ['gateway' => 'mock'],
    ]);

    // A real server: there is no card processor, and no shortcut.
    app()->detectEnvironment(fn () => 'production');

    $methods = $this->actingAs($user, 'sanctum')->getJson('/api/v1/wallet/add-money/methods')->assertOk()->json();
    expect(collect(data_get($methods, 'methods', []))->pluck('method_code')->all())->not->toContain('CARD_GATEWAY');

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/wallet/add-money/intent/'.$intent->intent_id.'/confirm')
        ->assertStatus(422);

    $wallets = app(WalletFlowService::class);
    expect($wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD'))->toBe(0.0);
});

test('money sent to someone who keeps another currency arrives as that currency', function () {
    $sender = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    $payee = User::factory()->create(['username' => 'payee']);
    App\Models\UserAppPreference::query()->create(['user_id' => $payee->id, 'currency' => 'USDT']);
    $wallets = app(WalletFlowService::class);
    $wallets->record($sender, $wallets->walletFor($sender, 'USD'), 'add_money', 'credit', 100, 0, 100);
    $usdtFor30Usd = $wallets->convertAmount(30, 'USD', 'USDT');

    $this->actingAs($sender, 'sanctum')
        ->postJson('/api/v1/wallet/transfer', [
            'recipient' => '@payee', 'amount' => 30, 'currency' => 'USD', 'pin' => '482915', 'safety_confirmed' => true,
        ])
        ->assertOk();

    $ledger = app(App\Services\Ledger\LedgerService::class);
    $transit = fn (string $currency) => $ledger->system(App\Services\Ledger\LedgerService::PURPOSE_P2P_TRANSIT, $currency)
        ->fresh()->balance()->isZero();

    expect($wallets->displayBalance($wallets->walletFor($payee, 'USD'), 'USD'))->toBe(0.0)
        ->and($wallets->displayBalance($wallets->walletFor($payee, 'USDT'), 'USDT'))->toBe($usdtFor30Usd)
        ->and($transit('USD'))->toBeTrue()
        ->and($transit('USDT'))->toBeTrue();
});
