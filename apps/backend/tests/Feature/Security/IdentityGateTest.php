<?php

use App\Models\KycSubmission;
use App\Models\RequestMoney;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Money leaves a wallet only once the owner's identity is verified. Adding money, receiving it
 * and declining a request stay open, so a new account can get going before the check.
 */

beforeEach(function () {
    Http::fake();
    $this->wallets = app(WalletFlowService::class);
    $this->newcomer = User::factory()->create(['username' => 'newcomer', 'transaction_pin' => '482915', 'account_status' => 'active']);
    $this->friend = User::factory()->identityVerified()->create(['username' => 'friend', 'transaction_pin' => '482915', 'account_status' => 'active']);
    $this->wallets->record($this->newcomer, $this->wallets->walletFor($this->newcomer, 'USD'), 'add_money', 'credit', 100, 0, 100);
});

function newcomerBalance($test): float
{
    return $test->wallets->displayBalance($test->wallets->walletFor($test->newcomer, 'USD'), 'USD');
}

dataset('money out', [
    'send' => ['/api/v1/wallet/transfer', ['recipient' => '@friend', 'amount' => 10, 'pin' => '482915', 'currency' => 'USD']],
    'pay' => ['/api/v1/wallet/payment/create', ['recipient' => '@friend', 'amount' => 10, 'pin' => '482915', 'currency' => 'USD']],
    'mobile wallet' => ['/api/v1/mfs/store', ['amount' => 10, 'pin' => '482915']],
    'bank transfer' => ['/api/v1/bank-transfer/store', ['amount' => 10, 'pin' => '482915']],
    'bill' => ['/api/v1/wallet/bill-pay/create', ['amount' => 10, 'pin' => '482915']],
    'education fee' => ['/api/v1/education-fee/store', ['amount' => 10, 'pin' => '482915']],
    'airtime' => ['/api/v1/airtime/store', ['amount' => 10, 'pin' => '482915']],
    'new card' => ['/api/v1/virtual-card/store', ['pin' => '482915']],
]);

test('an unverified account cannot move money out', function (string $path, array $body) {
    $this->actingAs($this->newcomer, 'sanctum')
        ->postJson($path, $body)
        ->assertStatus(403)
        ->assertJsonPath('reason_code', 'KYC_REQUIRED');

    expect(newcomerBalance($this))->toBe(100.0);
})->with('money out');

test('while the ID is being checked the answer says so', function () {
    KycSubmission::query()->create(['user_id' => $this->newcomer->id, 'level' => 1, 'status' => 'pending']);

    $this->actingAs($this->newcomer, 'sanctum')
        ->postJson('/api/v1/wallet/transfer', ['recipient' => '@friend', 'amount' => 10, 'pin' => '482915'])
        ->assertStatus(403)
        ->assertJsonPath('kyc_status', 'pending')
        ->assertJson(fn ($json) => $json->where('message', fn ($m) => str_contains($m, 'still checking'))->etc());
});

test('once verified the same account can send', function () {
    KycSubmission::query()->create(['user_id' => $this->newcomer->id, 'level' => 1, 'status' => 'approved']);

    $this->actingAs($this->newcomer, 'sanctum')
        ->postJson('/api/v1/wallet/transfer', ['recipient' => '@friend', 'amount' => 10, 'pin' => '482915', 'currency' => 'USD', 'safety_confirmed' => true])
        ->assertOk();

    expect(newcomerBalance($this))->toBe(90.0);
});

test('an unverified account can still receive money and decline a request', function () {
    $this->actingAs($this->friend, 'sanctum')
        ->postJson('/api/v1/wallet/transfer', ['recipient' => '@newcomer', 'amount' => 0.01, 'pin' => '482915', 'currency' => 'USD']);

    $this->actingAs($this->friend, 'sanctum')
        ->postJson('/api/v1/wallet/request-money/create', ['recipient' => '@newcomer', 'amount' => 5, 'currency' => 'USD'])
        ->assertSuccessful();
    $request = RequestMoney::query()->latest('id')->firstOrFail();

    $this->actingAs($this->newcomer, 'sanctum')
        ->postJson("/api/v1/wallet/request-money/{$request->id}/respond", ['action' => 'reject'])
        ->assertOk()
        ->assertJsonPath('status', 'REJECTED');

    $this->actingAs($this->newcomer, 'sanctum')
        ->postJson("/api/v1/wallet/request-money/{$request->id}/respond", ['action' => 'approve', 'pin' => '482915'])
        ->assertStatus(403);
});
