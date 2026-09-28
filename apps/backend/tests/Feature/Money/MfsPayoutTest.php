<?php

use App\Models\MfsTransfer;
use App\Models\User;
use App\Services\MfsLifecycleService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Wallet transfers (bKash, Nagad…) are sent by the operations team by hand. Nothing is marked
 * delivered because time passed: only operations, with the wallet's own transaction ID.
 */

beforeEach(function () {
    Http::fake();
    config(['services.resend.key' => 're_test', 'services.mfs.ops_inbox' => 'ops@nyzen.one']);
    $this->wallets = app(WalletFlowService::class);
    $this->lifecycle = app(MfsLifecycleService::class);
    $this->user = User::factory()->create();
    $wallet = $this->wallets->walletFor($this->user, 'USD');
    $this->wallets->record($this->user, $wallet, 'add_money', 'credit', 100, 0, 100);
    $this->tx = $this->wallets->record($this->user, $wallet, 'mfs', 'debit', 30, 1, -31,
        'bKash transfer', ['provider' => 'bkash', 'source_fee' => 1, 'source_total_debit' => 31], 'pending_review');
});

function mfsTransfer($test): MfsTransfer
{
    $test->lifecycle->syncTransaction($test->tx);

    return MfsTransfer::query()->where('transaction_id', $test->tx->id)->firstOrFail();
}

function mfsSenderBalance($test): float
{
    return $test->wallets->displayBalance($test->wallets->walletFor($test->user, 'USD'), 'USD');
}

test('a transfer is never marked delivered just because time passed', function () {
    mfsTransfer($this);
    $this->travel(3)->days();

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/mfs/details/'.$this->tx->tx_ref)->assertOk();
    $this->artisan('mfs:alert-overdue')->assertSuccessful();

    expect(mfsTransfer($this)->status)->toBe('pending_review')
        ->and($this->tx->fresh()->status)->toBe('pending_review');
});

test('delivered takes the wallet’s transaction ID, and shows it to the sender', function () {
    $transfer = mfsTransfer($this);

    $this->artisan('mfs:set-status', ['reference' => $transfer->reference, 'status' => 'completed'])->assertFailed();
    expect($transfer->fresh()->status)->toBe('pending_review');

    $this->artisan('mfs:set-status', ['reference' => $transfer->reference, 'status' => 'processing'])->assertSuccessful();
    $this->artisan('mfs:set-status', [
        'reference' => $transfer->reference, 'status' => 'completed', '--provider-ref' => 'BKX9A7Q2',
    ])->assertSuccessful();

    $transfer->refresh();
    expect($transfer->status)->toBe('success')
        ->and($transfer->provider_reference)->toBe('BKX9A7Q2')
        ->and(collect($transfer->timeline)->last()['description'])->toContain('BKX9A7Q2')
        ->and($transfer->meta['stamps'])->toHaveKeys(['queued', 'sending', 'delivered']);

    // Settled is settled.
    $this->artisan('mfs:set-status', ['reference' => $transfer->reference, 'status' => 'failed'])->assertFailed();
    expect(mfsSenderBalance($this))->toBe(69.0);
});

test('once operations starts sending, the sender can no longer cancel', function () {
    $transfer = mfsTransfer($this);
    $this->artisan('mfs:set-status', ['reference' => $transfer->reference, 'status' => 'processing'])->assertSuccessful();

    $this->actingAs($this->user, 'sanctum')->postJson('/api/v1/mfs/'.$this->tx->tx_ref.'/cancel')->assertStatus(422);
    expect(mfsSenderBalance($this))->toBe(69.0);
});

test('a transfer that could not be sent gives everything back', function () {
    $transfer = mfsTransfer($this);
    $this->artisan('mfs:set-status', [
        'reference' => $transfer->reference, 'status' => 'failed', '--note' => 'The number is not a bKash account.',
    ])->assertSuccessful();

    expect($transfer->fresh()->status)->toBe('failed')
        ->and(mfsSenderBalance($this))->toBe(100.0);
});

test('operations hears about a waiting transfer once, after the alert time', function () {
    config(['services.mfs.payout_alert_minutes' => 30]);
    mfsTransfer($this);

    expect($this->lifecycle->alertOverdue())->toBe(0);

    $this->travel(31)->minutes();
    expect($this->lifecycle->alertOverdue())->toBe(1)
        ->and($this->lifecycle->alertOverdue())->toBe(0);

    Http::assertSent(fn ($request) => str_contains($request->url(), 'resend.com')
        && in_array('ops@nyzen.one', (array) $request['to'], true));
});

test('the queue lists what is waiting', function () {
    $transfer = mfsTransfer($this);

    $this->artisan('mfs:queue')->expectsOutputToContain($transfer->reference)->assertSuccessful();
});
