<?php

use App\Models\AddMoneyIntent;
use App\Models\User;
use App\Services\BkashPaymentService;
use App\Services\DodoPaymentsService;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * A completed payment credits only the top-up it was opened for: not a bigger one, not twice.
 */

beforeEach(function () {
    Http::fake();
});

/** bKash answers with these payments, keyed by payment id. */
function fakeBkash(array $payments): void
{
    $bkash = Mockery::mock(BkashPaymentService::class)->makePartial();
    $lookup = fn (string $id) => $payments[$id] ?? throw new RuntimeException('Unknown payment');
    $bkash->shouldReceive('queryPayment')->andReturnUsing($lookup);
    $bkash->shouldReceive('executePayment')->andReturnUsing($lookup);
    app()->instance(BkashPaymentService::class, $bkash);
}

function bkashIntent(User $user, string $paymentId, string $payable): AddMoneyIntent
{
    return AddMoneyIntent::query()->create([
        'intent_id' => 'INT-BIG',
        'user_id' => $user->id,
        'method_code' => 'BKASH',
        'amount' => 5000,
        'currency' => 'BDT',
        'status' => 'PENDING',
        'meta' => [
            'gateway' => 'bkash_pgw',
            'bkash' => ['payment_id' => $paymentId, 'merchant_invoice' => 'NZINTBIG', 'payable_amount' => $payable],
        ],
    ]);
}

function bdtBalance(User $user): float
{
    $wallets = app(WalletFlowService::class);

    return $wallets->displayBalance($wallets->walletFor($user, 'BDT'), 'BDT');
}

test('a small bKash payment cannot be confirmed against a larger top-up', function () {
    $user = User::factory()->create();
    fakeBkash([
        'PAY-BIG' => ['paymentID' => 'PAY-BIG', 'transactionStatus' => 'Initiated', 'amount' => '5000.00'],
        'PAY-SMALL' => ['paymentID' => 'PAY-SMALL', 'transactionStatus' => 'Completed', 'amount' => '10.00', 'trxID' => 'T1'],
    ]);
    $intent = bkashIntent($user, 'PAY-BIG', '5000.00');

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/wallet/add-money/intent/'.$intent->intent_id.'/confirm', ['provider_reference' => 'PAY-SMALL']);

    $this->get('/api/v1/wallet/add-money/bkash/callback?intent_id=INT-BIG&paymentID=PAY-SMALL&status=success');

    expect(bdtBalance($user))->toBe(0.0);
});

test('a bKash payment for less than the top-up does not credit it', function () {
    $user = User::factory()->create();
    fakeBkash([
        'PAY-BIG' => ['paymentID' => 'PAY-BIG', 'transactionStatus' => 'Completed', 'amount' => '10.00', 'trxID' => 'T2'],
    ]);
    $intent = bkashIntent($user, 'PAY-BIG', '5000.00');

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/wallet/add-money/intent/'.$intent->intent_id.'/confirm')
        ->assertStatus(422);

    expect(bdtBalance($user))->toBe(0.0);
});

test('the bKash payment opened for the top-up credits it', function () {
    $user = User::factory()->create();
    fakeBkash([
        'PAY-BIG' => ['paymentID' => 'PAY-BIG', 'transactionStatus' => 'Completed', 'amount' => '5000.00', 'merchantInvoiceNumber' => 'NZINTBIG', 'trxID' => 'T3'],
    ]);
    $intent = bkashIntent($user, 'PAY-BIG', '5000.00');

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/wallet/add-money/intent/'.$intent->intent_id.'/confirm')
        ->assertOk();

    expect(bdtBalance($user))->toBe(5000.0);
});

test('a card payment made for one top-up cannot confirm another', function () {
    $user = User::factory()->create();
    $dodo = Mockery::mock(DodoPaymentsService::class)->makePartial();
    $dodo->shouldReceive('retrievePayment')->andReturn([
        'payment_id' => 'pay_old',
        'status' => 'succeeded',
        'metadata' => ['intent_id' => 'INT-OLD'],
    ]);
    app()->instance(DodoPaymentsService::class, $dodo);

    $intent = AddMoneyIntent::query()->create([
        'intent_id' => 'INT-NEW',
        'user_id' => $user->id,
        'method_code' => 'CARD_GATEWAY',
        'amount' => 900,
        'currency' => 'USD',
        'status' => 'PENDING',
        'meta' => ['gateway' => 'dodo_payments_sdk'],
    ]);

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/wallet/add-money/intent/'.$intent->intent_id.'/confirm', ['provider_reference' => 'pay_old'])
        ->assertStatus(422);

    $wallets = app(WalletFlowService::class);
    expect($wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD'))->toBe(0.0);
});
