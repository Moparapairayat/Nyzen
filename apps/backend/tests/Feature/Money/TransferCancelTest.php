<?php

use App\Models\User;
use App\Services\Ledger\LedgerService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * A transfer that has not left NyZen can be stopped, and the whole amount, fee included, comes
 * back. One already on its way cannot.
 */

beforeEach(function () {
    Http::fake([
        'ifsc.razorpay.com/*' => Http::response(['BANK' => 'HDFC Bank', 'BRANCH' => 'Andheri East']),
        '*' => Http::response(),
    ]);
    $this->wallets = app(WalletFlowService::class);
    $this->ledger = app(LedgerService::class);
    $this->user = User::factory()->create();
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 100, 0, 100);
});

function balance($test): float
{
    return $test->wallets->displayBalance($test->wallets->walletFor($test->user, 'USD'), 'USD');
}

function bankTransfer($test, string $status = 'pending_review')
{
    return $test->wallets->record($test->user, $test->wallets->walletFor($test->user, 'USD'), 'bank_transfer', 'debit', 40, 2, -42,
        'Bank transfer', ['total_debit' => 42, 'bank_transfer' => ['status_timeline' => [
            ['code' => 'submitted', 'state' => 'done'], ['code' => 'manual_review', 'state' => 'active'],
        ]]], $status);
}

test('a bank transfer in review is cancelled and fully refunded, fee included', function () {
    $tx = bankTransfer($this);
    expect(balance($this))->toBe(58.0);

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/bank-transfer/'.$tx->tx_ref.'/cancel')
        ->assertOk()
        ->assertJsonPath('transfer.status', 'cancelled')
        ->assertJsonPath('transfer.can_cancel', false);

    $system = fn (string $purpose) => $this->ledger->system($purpose, 'USD')->fresh()->balance()->toDecimal();
    expect(balance($this))->toBe(100.0)
        ->and($system(LedgerService::PURPOSE_FEES))->toBe('0.00')
        ->and($system(LedgerService::PURPOSE_PROVIDER_PAYABLE))->toBe('0.00');

    // Cancelling twice does not refund twice.
    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/bank-transfer/'.$tx->tx_ref.'/cancel')->assertStatus(422);
    expect(balance($this))->toBe(100.0);
});

test('a bank transfer already released cannot be cancelled', function () {
    $tx = bankTransfer($this, 'processing');

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/bank-transfer/'.$tx->tx_ref.'/cancel')->assertStatus(422);
    expect(balance($this))->toBe(58.0);
});

test('someone else cannot cancel your transfer', function () {
    $tx = bankTransfer($this);
    $other = User::factory()->create();

    $this->actingAs($other, 'sanctum')->postJson('/api/v1/bank-transfer/'.$tx->tx_ref.'/cancel')->assertNotFound();
    expect(balance($this))->toBe(58.0);
});

test('a wallet transfer still being checked is cancelled and refunded', function () {
    $tx = $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'mfs', 'debit', 30, 1, -31,
        'bKash transfer', ['provider' => 'bkash', 'source_fee' => 1, 'source_total_debit' => 31], 'pending_review');

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/mfs/'.$tx->tx_ref.'/cancel')
        ->assertOk();

    expect(balance($this))->toBe(100.0)
        ->and(App\Models\MfsTransfer::query()->where('transaction_id', $tx->id)->value('status'))->toBe('cancelled');

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/mfs/'.$tx->tx_ref.'/cancel')->assertStatus(422);
    expect(balance($this))->toBe(100.0);
});

test('a bank is named only in Bangladesh, from our own catalog, and never guessed', function () {
    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/bank-transfer/lookup?country=BD&field=swift_code&value=BRAKBDDH')
        ->assertOk()
        ->assertJsonPath('bank_name', 'BRAC Bank');

    // Banks elsewhere are not sent to, so not looked up.
    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/bank-transfer/lookup?country=IN&field=ifsc&value=HDFC0000060')
        ->assertNotFound();
    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/bank-transfer/lookup?country=GB&field=sort_code&value=601613')
        ->assertNotFound();
});

test('the wallet name check says it is unavailable rather than inventing a name', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/mfs/verify-account', ['country' => 'BD', 'provider_id' => 'bkash', 'account_number' => '01712345678'])
        ->assertOk()
        ->assertJsonPath('status', 'unavailable')
        ->assertJsonMissingPath('name');
});

test('the name check says it is unavailable rather than claiming a match', function () {
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/bank-transfer/verify-name', ['country' => 'GB', 'account_name' => 'Jane Doe', 'details' => ['sort_code' => '601613']])
        ->assertOk()
        ->assertJsonPath('result', 'unavailable');
});

test('payers into account details are grouped with their totals', function () {
    foreach ([[50, 'Acme Ltd'], [20, 'Acme Ltd'], [10, 'Jo Bloggs']] as [$amount, $name]) {
        $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'deposit', 'credit', $amount, 0, $amount,
            'Bank deposit', ['payer' => ['name' => $name, 'bank' => 'Chase', 'rail' => 'ach']]);
    }

    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/wallet/account-details/payers?currency=USD')
        ->assertOk()
        ->assertJsonCount(2, 'payers')
        ->assertJsonPath('payers.0.name', 'Acme Ltd')
        ->assertJsonPath('payers.0.total', 70)
        ->assertJsonPath('payers.0.count', 2);
});

test('a bank transfer goes only to a bank in Bangladesh, in taka', function () {
    $user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    $this->wallets->record($user, $this->wallets->walletFor($user, 'USD'), 'add_money', 'credit', 500, 0, 500);
    $send = fn (array $to) => $this->actingAs($user, 'sanctum')->postJson('/api/v1/bank-transfer/store', $to + [
        'amount' => 2000, 'pin' => '482915', 'account_number' => '1234567890123', 'account_name' => 'Rahim Uddin', 'currency' => 'USD',
    ]);

    $send(['country_code' => 'GB', 'payout_currency' => 'GBP', 'bank_name' => 'Barclays'])->assertUnprocessable()
        ->assertJsonPath('errors.country_code.0', 'Bank transfers go to banks in Bangladesh only.');
    $send(['country_code' => 'US', 'payout_currency' => 'USD', 'bank_name' => 'Chase'])->assertUnprocessable();
    expect($this->wallets->displayBalance($this->wallets->walletFor($user, 'USD'), 'USD'))->toBe(500.0);

    $send(['bank_id' => 'bdt-brac-bank', 'country_code' => 'BD', 'payout_currency' => 'BDT'])->assertOk();
});
