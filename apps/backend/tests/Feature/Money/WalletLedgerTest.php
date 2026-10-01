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
    credit($this->wallets, $this->user, 40, 'GBP');

    $usd = $this->ledger->userWallet($this->user, 'USD')->fresh();
    $eur = $this->ledger->userWallet($this->user, 'GBP')->fresh();

    expect($usd->balance()->toDecimal())->toBe('100.00')
        ->and($eur->balance()->toDecimal())->toBe('40.00')
        ->and(Wallet::where('user_id', $this->user->id)->count())->toBe(2)
        ->and((string) Wallet::where('user_id', $this->user->id)->where('currency', 'USD')->value('balance'))->toBe('100.00')
        ->and($this->ledger->derivedBalance($usd)->equals($usd->balance()))->toBeTrue();
});

test('spending one currency never touches another', function () {
    credit($this->wallets, $this->user, 100, 'USD');

    expect(fn () => debit($this->wallets, $this->user, 10, 'GBP'))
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
        ->and($transaction->journalEntry?->reference)->toBe($reference)
        ->and($transaction->currency)->toBe('GBP')
        ->and((string) $transaction->net_amount)->toBe('12.50');
});

test('money sent between users is conserved, and passes through transit', function () {
    $receiver = User::factory()->create();
    credit($this->wallets, $this->user, 50, 'USD');

    debit($this->wallets, $this->user, 20, 'USD');
    $this->wallets->record($receiver, $this->wallets->walletFor($receiver, 'USD'), 'transfer_receive', 'credit', 20, 0, 20);

    $system = fn (string $purpose) => $this->ledger->system($purpose, 'USD')->fresh()->balance()->toDecimal();
    expect($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('30.00')
        ->and($this->ledger->userWallet($receiver, 'USD')->fresh()->balance()->toDecimal())->toBe('20.00')
        // The top-up is money the gateway owes NyZen; the transfer left nothing behind.
        ->and($system(LedgerService::PURPOSE_PROVIDER_FLOAT))->toBe('50.00')
        ->and($system(LedgerService::PURPOSE_P2P_TRANSIT))->toBe('0.00')
        ->and($system(LedgerService::PURPOSE_CLEARING))->toBe('0.00');
});

test('a fee goes to fee income and the rest to what is owed the provider', function () {
    credit($this->wallets, $this->user, 100, 'USD');
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'bill_pay', 'debit', 40, 1.5, -41.5);

    $system = fn (string $purpose) => $this->ledger->system($purpose, 'USD')->fresh()->balance()->toDecimal();
    expect($this->ledger->userWallet($this->user, 'USD')->fresh()->balance()->toDecimal())->toBe('58.50')
        ->and($system(LedgerService::PURPOSE_PROVIDER_PAYABLE))->toBe('40.00')
        ->and($system(LedgerService::PURPOSE_FEES))->toBe('1.50');
});

test('every kind of wallet movement the app makes has its own counter-account', function () {
    $types = ['add_money', 'transfer', 'transfer_receive', 'request_money_paid', 'request_money_received', 'bill_pay',
        'airtime', 'airtime_refund', 'mfs', 'mfs_refund', 'education_fee', 'make_payment', 'make_payment_received', 'bank_transfer',
        'virtual_card_fund', 'virtual_card_withdraw', 'virtual_card_issue', 'bank_account_setup_fee',
        'bank_account_monthly_fee', 'rewards_cashback', 'payment_link_paid', 'payment_link_received'];

    foreach ($types as $type) {
        expect(WalletFlowService::counterPurposeFor($type))->not->toBe(LedgerService::PURPOSE_CLEARING, $type);
    }
});

test('debits and credits across the whole ledger always cancel out', function () {
    credit($this->wallets, $this->user, 100, 'USD');
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'bill_pay', 'debit', 40, 1.5, -41.5);
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'virtual_card_fund', 'debit', 10, 0, -10);

    $net = App\Models\Posting::query()
        ->selectRaw("SUM(CASE WHEN direction = 'debit' THEN amount_minor ELSE -amount_minor END) as net")
        ->value('net');

    expect((int) $net)->toBe(0);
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
    Wallet::create(['user_id' => $this->user->id, 'currency' => 'GBP', 'balance' => '15.30', 'status' => 'active']);

    $this->artisan('ledger:open-balances')->assertSuccessful();
    $this->artisan('ledger:open-balances')->assertSuccessful();

    expect(JournalEntry::where('type', 'opening_balance')->count())->toBe(1)
        ->and($this->ledger->userWallet($this->user, 'GBP')->fresh()->balance()->toDecimal())->toBe('15.30');
});

test('the wallet summary reports real per-currency balances', function () {
    credit($this->wallets, $this->user, 100, 'USD');
    credit($this->wallets, $this->user, 10, 'GBP');

    $summary = $this->wallets->summarizeWallets($this->user, 'USD');
    $byCurrency = collect($summary['wallets'])->keyBy('currency');

    expect($summary['wallet']['available_balance'])->toEqualMoney(100)
        ->and($byCurrency['USD']['available_balance'])->toEqualMoney(100)
        ->and($byCurrency['GBP']['available_balance'])->toEqualMoney(10)
        ->and($byCurrency['USDT']['available_balance'])->toEqualMoney(0)
        ->and($byCurrency['USDT']['is_opened'])->toBeFalse()
        ->and($summary['total_balance'])->toBeGreaterThan(100.0);
});
