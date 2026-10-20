<?php

use App\Contracts\FxRateProvider;
use App\Models\FxQuote;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Fx\FxService;
use App\Services\Ledger\LedgerService;
use App\Services\WalletFlowService;
use Illuminate\Validation\ValidationException;

beforeEach(function () {
    config(['fx.spread_percent' => '0.50', 'fx.quote_ttl_seconds' => 30, 'fx.min_amount' => '1']);

    // Fixed rates so every expected amount below is exact.
    app()->instance(FxRateProvider::class, new class implements FxRateProvider
    {
        public function midRate(string $from, string $to): string
        {
            // Customers hold dollars and USDT, pinned one to one.
            return '1';
        }
    });

    $this->fx = app(FxService::class);
    $this->ledger = app(LedgerService::class);
    $this->wallets = app(WalletFlowService::class);
    $this->user = User::factory()->create();
});

function topUp(WalletFlowService $wallets, User $user, float $amount, string $currency): void
{
    $wallets->record($user, $wallets->walletFor($user, $currency), 'add_money', 'credit', $amount, 0, $amount);
}

test('a quote takes the spread from what the customer receives', function () {
    $quote = $this->fx->quote($this->user, 'USD', 'USDT', '100');

    expect($quote->sell()->toDecimal())->toBe('100.00')
        ->and($quote->buy()->toDecimal())->toBe('99.50')
        ->and($quote->spread()->toDecimal())->toBe('0.50')
        ->and($quote->customer_rate)->toBe('0.99500000')
        ->and($quote->status)->toBe(FxQuote::STATUS_OPEN);
});

test('converting moves money between the two balances and books the margin', function () {
    topUp($this->wallets, $this->user, 150, 'USD');
    $quote = $this->fx->quote($this->user, 'USD', 'USDT', '100');

    $this->fx->convert($this->user, $quote->uuid);

    expect($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('50.00')
        ->and($this->ledger->userWallet($this->user, 'USDT')->fresh()->balance()->toDecimal())->toBe('99.50')
        ->and($this->ledger->system(LedgerService::PURPOSE_FX_REVENUE, 'USDT')->fresh()->balance()->toDecimal())->toBe('0.50')
        ->and(Transaction::where('type', 'currency_convert')->count())->toBe(2)
        ->and($quote->fresh()->status)->toBe(FxQuote::STATUS_CONVERTED);
});

test('a quote converts only once', function () {
    topUp($this->wallets, $this->user, 300, 'USD');
    $quote = $this->fx->quote($this->user, 'USD', 'USDT', '100');

    $this->fx->convert($this->user, $quote->uuid);
    $this->fx->convert($this->user, $quote->uuid);

    expect($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('200.00')
        ->and(Transaction::where('type', 'currency_convert')->count())->toBe(2);
});

test('an expired quote cannot be used', function () {
    topUp($this->wallets, $this->user, 100, 'USD');
    $quote = $this->fx->quote($this->user, 'USD', 'USDT', '50');

    $this->travel(31)->seconds();

    expect(fn () => $this->fx->convert($this->user, $quote->uuid))
        ->toThrow(ValidationException::class, 'This rate has expired.');
    expect($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('100.00');
});

test("one user cannot use another user's quote", function () {
    topUp($this->wallets, $this->user, 100, 'USD');
    $quote = $this->fx->quote($this->user, 'USD', 'USDT', '50');

    $this->fx->convert(User::factory()->create(), $quote->uuid);
})->throws(ValidationException::class, 'This quote was not found.');

test('a conversion larger than the balance is refused and changes nothing', function () {
    topUp($this->wallets, $this->user, 20, 'USD');
    $quote = $this->fx->quote($this->user, 'USD', 'USDT', '50');

    expect(fn () => $this->fx->convert($this->user, $quote->uuid))
        ->toThrow(ValidationException::class, "You don't have enough USD");

    expect($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('20.00')
        ->and(Transaction::where('type', 'currency_convert')->count())->toBe(0)
        ->and($quote->fresh()->status)->toBe(FxQuote::STATUS_OPEN);
});

test('invalid requests are rejected with a clear reason', function (string $from, string $to, string $amount, string $message) {
    expect(fn () => $this->fx->quote($this->user, $from, $to, $amount))
        ->toThrow(ValidationException::class, $message);
})->with([
    'same currency' => ['USD', 'USD', '10', 'Choose two different currencies.'],
    'unsupported' => ['USD', 'XAF', '10', 'not available for conversion'],
    'no longer a balance' => ['USD', 'GBP', '10', 'not available for conversion'],
    'below minimum' => ['USD', 'USDT', '0.05', 'The smallest amount you can convert is 0.10 USD.'],
    'too precise' => ['USD', 'USDT', '10.001', 'Enter a valid amount in USD.'],
]);

test('the API quotes and converts', function () {
    topUp($this->wallets, $this->user, 100, 'USD');

    $quote = $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/wallet/convert/quote', ['from_currency' => 'USD', 'to_currency' => 'USDT', 'amount' => '10'])
        ->assertOk()
        ->assertJsonPath('quote.sell.amount', '10.00')
        ->assertJsonPath('quote.buy.amount', '9.95')
        ->assertJsonPath('quote.fee.amount', '0.05')
        ->json('quote');

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/wallet/convert', ['quote_id' => $quote['id']])
        ->assertOk()
        ->assertJsonPath('conversion.status', FxQuote::STATUS_CONVERTED);

    expect($this->ledger->userWallet($this->user, 'USDT')->fresh()->balance()->toDecimal())->toBe('9.95');
});
