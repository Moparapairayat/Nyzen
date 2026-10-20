<?php

use App\Models\KycSubmission;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

beforeEach(function () {
    config()->set('services.usd_account', [
        'bank_name' => 'Harbor Point Bank, N.A.',
        'bank_address' => '400 Harbor Boulevard, New York, NY 10004, United States',
        'ach_routing' => '021000099',
        'wire_routing' => '021000098',
        'swift' => 'HRBPUS33XXX',
        'account_type' => 'Checking',
    ]);

    $this->user = User::factory()->create([
        'address' => '12 Lake Road',
        'city' => 'Dhaka',
        'zip' => '1212',
        'country_code' => 'BD',
    ]);
    KycSubmission::create(['user_id' => $this->user->id, 'level' => 1, 'status' => 'approved']);

    $wallets = app(WalletFlowService::class);
    $wallets->record($this->user, $wallets->walletFor($this->user, 'USD'), 'add_money', 'credit', 50, 0, 50);
});

test('a USD account is opened with the configured bank and an account number of its own', function () {
    $account = $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/bank-transfer/account', ['currency' => 'USD'])
        ->assertOk()
        ->json('account');

    expect($account['bank_name'])->toBe('Harbor Point Bank, N.A.')
        ->and($account['routing_number'])->toBe('021000099')
        ->and($account['wire_routing_number'])->toBe('021000098')
        ->and($account['swift_code'])->toBe('HRBPUS33XXX')
        ->and($account['iban'])->toBeNull()
        ->and($account['account_number'])->toMatch('/^[1-9]\d{11}$/')
        ->and($account['account_ready'])->toBeTrue();

    $this->actingAs($this->user, 'sanctum')
        ->getJson('/api/v1/bank-transfer/account-details/USD')
        ->assertOk()
        ->assertJsonPath('account.account_number', $account['account_number'])
        ->assertJsonPath('account.bank_address', '400 Harbor Boulevard, New York, NY 10004, United States');
});

test('two customers get different account numbers', function () {
    $other = User::factory()->create([
        'address' => '3 Hill Street',
        'city' => 'Sylhet',
        'zip' => '3100',
        'country_code' => 'BD',
    ]);
    KycSubmission::create(['user_id' => $other->id, 'level' => 1, 'status' => 'approved']);
    $wallets = app(WalletFlowService::class);
    $wallets->record($other, $wallets->walletFor($other, 'USD'), 'add_money', 'credit', 50, 0, 50);

    $first = $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/bank-transfer/account', ['currency' => 'USD'])
        ->json('account.account_number');
    $second = $this->actingAs($other, 'sanctum')
        ->postJson('/api/v1/bank-transfer/account', ['currency' => 'USD'])
        ->json('account.account_number');

    expect($first)->not->toBe($second);
});
