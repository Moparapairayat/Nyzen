<?php

use App\Models\BillPayment;
use App\Models\Transaction;
use App\Models\User;
use App\Models\UserNotification;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * A bill paid by hand is moved on by operations: marked paid with the biller's reference, or
 * failed, which gives back everything it took. Either way the person hears about it.
 */

beforeEach(function () {
    Http::fake();
    $this->user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    $this->wallets = app(WalletFlowService::class);
    // Customers hold dollars: a bill in taka is paid from the USD balance.
    $this->wallets->record($this->user, $this->wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 500, 0, 500);

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/wallet/bill-pay/create', [
        'category' => 'electricity',
        'biller_id' => 'dpdc',
        'account_number' => '0123456789',
        'billing_month' => '2026-09',
        'amount' => 1500,
        'pin' => '482915',
        'currency' => 'USD',
    ])->assertOk();
    $this->bill = Transaction::query()->where('type', 'bill_pay')->where('direction', 'debit')->firstOrFail();
});

function billUsdLeft($test): float
{
    return $test->wallets->displayBalance($test->wallets->walletFor($test->user, 'USD'), 'USD');
}

test('the queue lists the bill waiting to be paid', function () {
    expect(Artisan::call('payouts:queue'))->toBe(0);
    $output = Artisan::output();

    expect($output)->toContain($this->bill->tx_ref)
        ->and($output)->toContain('Bill payment')
        ->and($output)->toContain('0123456789');
});

test('a bill marked paid needs the biller reference and then shows as done', function () {
    $this->artisan('payouts:set-status', ['reference' => $this->bill->tx_ref, 'status' => 'completed'])->assertFailed();

    $this->artisan('payouts:set-status', ['reference' => $this->bill->tx_ref, 'status' => 'completed', '--provider-ref' => 'DPDC-778812'])
        ->assertSuccessful();

    $bill = $this->bill->fresh();
    expect($bill->status)->toBe('success')
        ->and(data_get($bill->meta, 'provider_reference'))->toBe('DPDC-778812')
        ->and(collect(data_get($bill->meta, 'timeline'))->pluck('state')->unique()->values()->all())->toBe(['done'])
        ->and(BillPayment::query()->where('transaction_id', $bill->id)->value('status'))->toBe('completed')
        ->and(UserNotification::query()->where('user_id', $this->user->id)->where('title', 'Bill payment done')->exists())->toBeTrue();

    $this->artisan('payouts:queue')->expectsOutputToContain('Nothing waiting')->assertSuccessful();
});

test('a bill that cannot be paid gives everything back, once', function () {
    $before = billUsdLeft($this);
    $taken = abs((float) data_get($this->bill->meta, 'source_total_debit'));

    $this->artisan('payouts:set-status', ['reference' => $this->bill->tx_ref, 'status' => 'failed', '--note' => 'Account number not found at DPDC.'])
        ->assertSuccessful();
    $this->artisan('payouts:set-status', ['reference' => $this->bill->tx_ref, 'status' => 'failed'])->assertFailed();

    expect(billUsdLeft($this))->toBe(round($before + $taken, 2))
        ->and(billUsdLeft($this))->toBe(500.0)
        ->and($this->bill->fresh()->status)->toBe('failed')
        ->and(collect(data_get($this->bill->fresh()->meta, 'timeline'))->firstWhere('state', 'failed')['description'])->toBe('Account number not found at DPDC.');
});

test('a paid bill cannot be failed afterwards', function () {
    $this->artisan('payouts:set-status', ['reference' => $this->bill->tx_ref, 'status' => 'completed', '--provider-ref' => 'DPDC-1'])->assertSuccessful();

    $this->artisan('payouts:set-status', ['reference' => $this->bill->tx_ref, 'status' => 'failed'])->assertFailed();

    expect(billUsdLeft($this))->toBeLessThan(500.0);
});
