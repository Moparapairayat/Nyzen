<?php

use App\Models\BillPayment;
use App\Models\SavedBiller;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function () {
    Http::fake();
    $this->user = User::factory()->identityVerified()->create(['transaction_pin' => '482915']);
    $wallets = app(WalletFlowService::class);
    // Customers hold dollars: a bill in taka is paid from the USD balance.
    $wallets->record($this->user, $wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 500, 0, 500);

    $this->payBill = fn (array $overrides = []) => $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/wallet/bill-pay/create', array_merge([
            'category' => 'electricity',
            'biller_id' => 'dpdc',
            'account_number' => '0123456789',
            'billing_month' => '2026-09',
            'amount' => 1500,
            'pin' => '482915',
            'currency' => 'USD',
        ], $overrides));
});

test('paying a bill answers with the bill, its amounts and the biller', function () {
    ($this->payBill)()
        ->assertOk()
        ->assertJsonPath('wallet.bill_payment.biller', 'DPDC')
        ->assertJsonPath('wallet.bill_payment.account_number', '0123456789')
        ->assertJsonPath('wallet.bill_payment.billing_month', '2026-09')
        ->assertJsonPath('wallet.bill_payment.bill_currency', 'BDT')
        ->assertJsonPath('wallet.bill_payment.wallet_debit_currency', 'USD')
        ->assertJsonPath('wallet.bill_payment.status_text', fn ($text) => is_string($text) && $text !== '');

    // The answer came from the saved bill, not the stand-in used when there is none.
    $bill = BillPayment::query()->firstOrFail();
    expect((float) $bill->payout_amount)->toBe(1500.0)
        ->and($bill->source_currency)->toBe('USD')
        ->and((float) $bill->source_total_debit)->toBeGreaterThan(0.0)->toBeLessThan(500.0);
});

test('bill history lists paid bills', function () {
    $paid = ($this->payBill)()->assertOk();

    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/wallet/bill-pay/history')
        ->assertOk()
        ->assertJsonCount(1, 'utility_bills')
        ->assertJsonPath('utility_bills.0.biller', 'DPDC')
        ->assertJsonPath('utility_bills.0.bill_amount', 1500)
        ->assertJsonPath('utility_bills.0.trx', $paid->json('wallet.bill_payment.trx'));
});

test('a wrong PIN pays nothing', function () {
    ($this->payBill)(['pin' => '111111'])
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['pin']);

    expect(BillPayment::query()->count())->toBe(0);
});

test('an account without a PIN cannot pay, whatever PIN it sends', function () {
    $this->user->forceFill(['transaction_pin' => null])->save();

    foreach (['', '482915', '000000'] as $pin) {
        ($this->payBill)(['pin' => $pin])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['pin']);
    }

    expect(BillPayment::query()->count())->toBe(0);
});

test('billers carry a logo once one is set, and none before', function () {
    config(['bill_pay.logos' => ['dpdc' => 'https://cdn.example.com/billers/dpdc.png']]);

    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/wallet/bill-pay/create')
        ->assertOk()
        ->assertJsonPath('billers.electricity.0.id', 'dpdc')
        ->assertJsonPath('billers.electricity.0.logo_url', 'https://cdn.example.com/billers/dpdc.png')
        ->assertJsonPath('billers.electricity.1.logo_url', null);
});

test('a logo kept in our own public folder is served as a full URL', function () {
    config(['bill_pay.logos' => ['dpdc' => 'billers/dpdc.png']]);

    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/wallet/bill-pay/create')
        ->assertOk()
        ->assertJsonPath('billers.electricity.0.logo_url', asset('billers/dpdc.png'));
});

test('a paid bill is saved to pay again, once per account', function () {
    ($this->payBill)()->assertOk();
    ($this->payBill)(['amount' => 1800])->assertOk();

    $catalog = $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/wallet/bill-pay/create')
        ->assertOk()
        ->assertJsonCount(1, 'saved_billers')
        ->assertJsonPath('saved_billers.0.biller_id', 'dpdc')
        ->assertJsonPath('saved_billers.0.category', 'electricity')
        ->assertJsonPath('saved_billers.0.account_number', '0123456789')
        ->assertJsonPath('saved_billers.0.account_last4', '6789')
        ->assertJsonPath('saved_billers.0.last_amount', 1800);

    // The account number is only stored encrypted.
    $row = SavedBiller::query()->firstOrFail();
    expect($row->getRawOriginal('account_number_encrypted'))->not->toContain('0123456789')
        ->and($catalog->json('saved_billers.0.id'))->toBe($row->id);
});

test('saved billers can be removed, but only your own', function () {
    ($this->payBill)()->assertOk();
    ($this->payBill)(['biller_id' => 'desco', 'account_number' => '5550001111'])->assertOk();
    $mine = SavedBiller::query()->where('biller_id', 'dpdc')->firstOrFail();

    $someoneElse = User::factory()->create();
    $theirs = SavedBiller::query()->create([
        'user_id' => $someoneElse->id,
        'category' => 'gas',
        'biller_id' => 'titas',
        'biller_name' => 'Titas Gas',
        'account_number_encrypted' => 'x',
        'account_number_hash' => 'h',
        'last_paid_at' => now(),
    ]);

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/wallet/bill-pay/saved/delete', ['ids' => [$mine->id, $theirs->id]])
        ->assertOk()
        ->assertJsonPath('deleted', 1)
        ->assertJsonCount(1, 'saved_billers')
        ->assertJsonPath('saved_billers.0.biller_id', 'desco');

    expect(SavedBiller::query()->whereKey($theirs->id)->exists())->toBeTrue();
});

test('an insurance premium can be paid and is saved under its own category', function () {
    ($this->payBill)([
        'category' => 'insurance',
        'biller_id' => 'metlife',
        'biller' => 'MetLife Bangladesh',
        'account_number' => 'POL-99120',
        'customer_name' => 'Mopara Pair Ayat',
        'billing_month' => '2026-09',
        'amount' => 2500,
    ])
        ->assertOk()
        ->assertJsonPath('wallet.bill_payment.biller', 'MetLife Bangladesh')
        ->assertJsonPath('wallet.bill_payment.category', 'insurance');

    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/wallet/bill-pay/create')
        ->assertOk()
        ->assertJsonPath('saved_billers.0.biller_id', 'metlife')
        ->assertJsonPath('saved_billers.0.category', 'insurance')
        ->assertJsonPath('saved_billers.0.customer_name', 'Mopara Pair Ayat');
});
