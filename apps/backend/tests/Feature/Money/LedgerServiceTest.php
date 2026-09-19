<?php

use App\Models\JournalEntry;
use App\Models\Posting;
use App\Models\User;
use App\Services\Ledger\InsufficientFundsException;
use App\Services\Ledger\LedgerService;
use App\Services\Ledger\Leg;
use App\Services\Ledger\UnbalancedEntryException;
use App\Support\Money\CurrencyMismatchException;
use App\Support\Money\Money;

beforeEach(function () {
    $this->ledger = app(LedgerService::class);
    $this->user = User::factory()->create();
});

/** Credit a user's wallet from the provider float, as a top-up would. */
function fund(LedgerService $ledger, User $user, string $amount, string $currency): void
{
    $money = Money::of($amount, $currency);
    $ledger->post('test_top_up', [
        Leg::debit($ledger->system(LedgerService::PURPOSE_PROVIDER_FLOAT, $currency), $money),
        Leg::credit($ledger->userWallet($user, $currency), $money),
    ], $user);
}

test('a balanced entry moves money and the cache matches the postings', function () {
    fund($this->ledger, $this->user, '100.00', 'USD');

    $wallet = $this->ledger->userWallet($this->user, 'USD')->fresh();
    $float = $this->ledger->system(LedgerService::PURPOSE_PROVIDER_FLOAT, 'USD')->fresh();

    expect($wallet->balance()->toDecimal())->toBe('100.00')
        ->and($float->balance()->toDecimal())->toBe('100.00')
        ->and($this->ledger->derivedBalance($wallet)->equals($wallet->balance()))->toBeTrue()
        ->and($this->ledger->derivedBalance($float)->equals($float->balance()))->toBeTrue();
});

test('an unbalanced entry is rejected and writes nothing', function () {
    $wallet = $this->ledger->userWallet($this->user, 'USD');
    $fees = $this->ledger->system(LedgerService::PURPOSE_FEES, 'USD');

    expect(fn () => $this->ledger->post('broken', [
        Leg::debit($wallet, Money::of('10.00', 'USD')),
        Leg::credit($fees, Money::of('9.99', 'USD')),
    ], $this->user))->toThrow(UnbalancedEntryException::class);

    expect(JournalEntry::count())->toBe(0)->and(Posting::count())->toBe(0);
});

test('a user wallet can never go negative', function () {
    fund($this->ledger, $this->user, '5.00', 'USD');
    $wallet = $this->ledger->userWallet($this->user, 'USD');

    expect(fn () => $this->ledger->post('spend', [
        Leg::debit($wallet, Money::of('5.01', 'USD')),
        Leg::credit($this->ledger->system(LedgerService::PURPOSE_SUSPENSE, 'USD'), Money::of('5.01', 'USD')),
    ], $this->user))->toThrow(InsufficientFundsException::class);

    expect($wallet->fresh()->balance()->toDecimal())->toBe('5.00')
        ->and(JournalEntry::count())->toBe(1);
});

test('the same idempotency key posts once', function () {
    $wallet = $this->ledger->userWallet($this->user, 'USD');
    $float = $this->ledger->system(LedgerService::PURPOSE_PROVIDER_FLOAT, 'USD');
    $legs = [Leg::debit($float, Money::of('20.00', 'USD')), Leg::credit($wallet, Money::of('20.00', 'USD'))];

    $first = $this->ledger->post('top_up', $legs, $this->user, 'topup-123');
    $second = $this->ledger->post('top_up', $legs, $this->user, 'topup-123');

    expect($second->id)->toBe($first->id)
        ->and(Posting::count())->toBe(2)
        ->and($wallet->fresh()->balance()->toDecimal())->toBe('20.00');
});

test('an idempotency key cannot be reused for a different operation', function () {
    $wallet = $this->ledger->userWallet($this->user, 'USD');
    $float = $this->ledger->system(LedgerService::PURPOSE_PROVIDER_FLOAT, 'USD');
    $legs = [Leg::debit($float, Money::of('1.00', 'USD')), Leg::credit($wallet, Money::of('1.00', 'USD'))];

    $this->ledger->post('top_up', $legs, $this->user, 'key-1');
    $this->ledger->post('refund', $legs, $this->user, 'key-1');
})->throws(LogicException::class);

test('a conversion balances in each currency separately', function () {
    fund($this->ledger, $this->user, '100.00', 'USD');

    $usdWallet = $this->ledger->userWallet($this->user, 'USD');
    $eurWallet = $this->ledger->userWallet($this->user, 'EUR');
    $this->ledger->post('fx_conversion', [
        Leg::debit($usdWallet, Money::of('100.00', 'USD')),
        Leg::credit($this->ledger->system(LedgerService::PURPOSE_FX_POSITION, 'USD'), Money::of('100.00', 'USD')),
        Leg::debit($this->ledger->system(LedgerService::PURPOSE_FX_POSITION, 'EUR'), Money::of('92.00', 'EUR')),
        Leg::credit($eurWallet, Money::of('91.54', 'EUR')),
        Leg::credit($this->ledger->system(LedgerService::PURPOSE_FX_REVENUE, 'EUR'), Money::of('0.46', 'EUR')),
    ], $this->user);

    expect($usdWallet->fresh()->balance()->toDecimal())->toBe('0.00')
        ->and($eurWallet->fresh()->balance()->toDecimal())->toBe('91.54')
        ->and($this->ledger->system(LedgerService::PURPOSE_FX_REVENUE, 'EUR')->fresh()->balance()->toDecimal())->toBe('0.46');
});

test('a leg in the wrong currency for its account is rejected', function () {
    $this->ledger->post('mismatch', [
        Leg::debit($this->ledger->userWallet($this->user, 'USD'), Money::of('1.00', 'EUR')),
        Leg::credit($this->ledger->system(LedgerService::PURPOSE_FEES, 'EUR'), Money::of('1.00', 'EUR')),
    ], $this->user);
})->throws(CurrencyMismatchException::class);

test('each user and currency gets exactly one wallet account', function () {
    $first = $this->ledger->userWallet($this->user, 'usd');
    $second = $this->ledger->userWallet($this->user, 'USD');

    expect($second->id)->toBe($first->id)
        ->and($first->code)->toBe("user:{$this->user->id}:USD");
});
