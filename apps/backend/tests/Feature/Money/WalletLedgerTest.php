<?php

use App\Models\JournalEntry;
use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;
use App\Services\Ledger\LedgerService;
use App\Services\WalletFlowService;
use Illuminate\Validation\ValidationException;

beforeEach(function () {
    $this->wallets = app(WalletFlowService::class);
    $this->ledger = app(LedgerService::class);
    $this->user = User::factory()->create();
});

function credit(WalletFlowService $wallets, User $user, float $amount, string $currency): Transaction
{
    return $wallets->record($user, $wallets->walletFor($user, $currency), 'add_money', 'credit', $amount, 0, $amount);
}

function debit(WalletFlowService $wallets, User $user, float $amount, string $currency): Transaction
{
    return $wallets->record($user, $wallets->walletFor($user, $currency), 'transfer', 'debit', $amount, 0, -$amount);
}

test('each currency is its own balance, backed by the ledger', function () {
    credit($this->wallets, $this->user, 100, 'USD');
    credit($this->wallets, $this->user, 40, 'EUR');

    $usd = $this->ledger->userWallet($this->user, 'USD')->fresh();
    $eur = $this->ledger->userWallet($this->user, 'EUR')->fresh();

    expect($usd->balance()->toDecimal())->toBe('100.00')
        ->and($eur->balance()->toDecimal())->toBe('40.00')
        ->and(Wallet::where('user_id', $this->user->id)->count())->toBe(2)
        ->and((string) Wallet::where('user_id', $this->user->id)->where('currency', 'USD')->value('balance'))->toBe('100.00')
        ->and($this->ledger->derivedBalance($usd)->equals($usd->balance()))->toBeTrue();
});

test('spending one currency never touches another', function () {
    credit($this->wallets, $this->user, 100, 'USD');

    expect(fn () => debit($this->wallets, $this->user, 10, 'EUR'))
        ->toThrow(ValidationException::class, 'Insufficient balance.');

    expect($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('100.00');
});

test('an overdraft is refused and leaves no trace', function () {
    credit($this->wallets, $this->user, 25, 'USD');
    $before = [Transaction::count(), JournalEntry::count()];

    expect(fn () => debit($this->wallets, $this->user, 25.01, 'USD'))
        ->toThrow(ValidationException::class, 'Insufficient balance.');

    expect([Transaction::count(), JournalEntry::count()])->toBe($before)
        ->and($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('25.00');
});

test('every transaction points at its journal entry', function () {
    $transaction = credit($this->wallets, $this->user, 12.5, 'GBP');
    $reference = $transaction->meta['journal_entry'] ?? null;

    expect($reference)->not->toBeNull()
        ->and(JournalEntry::where('reference', $reference)->exists())->toBeTrue()
        ->and($transaction->currency)->toBe('GBP')
        ->and((string) $transaction->net_amount)->toBe('12.50');
});

test('money sent between users is conserved', function () {
    $receiver = User::factory()->create();
    credit($this->wallets, $this->user, 50, 'USD');

    debit($this->wallets, $this->user, 20, 'USD');
    credit($this->wallets, $receiver, 20, 'USD');

    $clearing = $this->ledger->system(LedgerService::PURPOSE_CLEARING, 'USD')->fresh();
    // The top-up came in through clearing; the transfer passed through it and
    // left it where the top-up had put it.
    expect($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('30.00')
        ->and($this->ledger->userWallet($receiver, 'USD')->fresh()->balance()->toDecimal())->toBe('20.00')
        ->and($clearing->balance()->toDecimal())->toBe('50.00');
});

test('a balance from before the ledger is carried over exactly once', function () {
    $legacy = Wallet::create(['user_id' => $this->user->id, 'currency' => 'USD', 'balance' => '80.00', 'status' => 'active']);

    debit($this->wallets, $this->user, 30, 'USD');
    debit($this->wallets, $this->user, 10, 'USD');

    expect(JournalEntry::where('idempotency_key', "opening-balance:wallet:{$legacy->id}")->count())->toBe(1)
        ->and($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('40.00')
        ->and((string) $legacy->fresh()->balance)->toBe('40.00');
});

test('the opening-balance command is safe to run twice', function () {
    Wallet::create(['user_id' => $this->user->id, 'currency' => 'EUR', 'balance' => '15.30', 'status' => 'active']);

    $this->artisan('ledger:open-balances')->assertSuccessful();
    $this->artisan('ledger:open-balances')->assertSuccessful();

    expect(JournalEntry::where('type', 'opening_balance')->count())->toBe(1)
        ->and($this->ledger->userWallet($this->user, 'EUR')->fresh()->balance()->toDecimal())->toBe('15.30');
});

test('the wallet summary reports real per-currency balances', function () {
    credit($this->wallets, $this->user, 100, 'USD');
    credit($this->wallets, $this->user, 10, 'EUR');

    $summary = $this->wallets->summarizeWallets($this->user, 'USD');
    $byCurrency = collect($summary['wallets'])->keyBy('currency');

    expect($summary['wallet']['available_balance'])->toEqualMoney(100)
        ->and($byCurrency['USD']['available_balance'])->toEqualMoney(100)
        ->and($byCurrency['EUR']['available_balance'])->toEqualMoney(10)
        ->and($byCurrency['GBP']['available_balance'])->toEqualMoney(0)
        ->and($byCurrency['GBP']['is_opened'])->toBeFalse()
        ->and($summary['total_balance'])->toBeGreaterThan(100.0);
});
