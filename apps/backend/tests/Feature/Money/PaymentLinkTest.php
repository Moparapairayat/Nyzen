<?php

use App\Models\PaymentLink;
use App\Models\User;
use App\Services\WalletFlowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Payment links: one person makes and shares a link, another pays it from their wallet.
 */

beforeEach(function () {
    Http::fake();
    $this->wallets = app(WalletFlowService::class);
    $this->owner = User::factory()->identityVerified()->create(['name' => 'Rafi Owner']);
    $this->payer = User::factory()->identityVerified()->create(['name' => 'Mina Payer', 'transaction_pin' => '482915']);
    $this->wallets->record($this->payer, $this->wallets->walletFor($this->payer, 'USD'), 'add_money', 'credit', 100, 0, 100);
});

function usd(User $user): float
{
    $wallets = app(WalletFlowService::class);

    return $wallets->displayBalance($wallets->walletFor($user, 'USD'), 'USD');
}

function makeLink($test, array $body = []): array
{
    return $test->actingAs($test->owner, 'sanctum')
        ->postJson('/api/v1/wallet/payment-links', $body + ['amount' => 25, 'currency' => 'USD', 'note' => 'Dinner', 'reusable' => false, 'expires_in_days' => 7])
        ->assertCreated()
        ->json('payment_link');
}

test('a link is made, paid once, and shows who paid', function () {
    $link = makeLink($this);
    expect($link['status'])->toBe('active')
        ->and($link['url'])->toEndWith('/pay/'.$link['slug']);

    $this->actingAs($this->payer, 'sanctum')
        ->getJson('/api/v1/pay-links/'.$link['slug'])
        ->assertOk()
        ->assertJsonPath('payment_link.payee.name', 'Rafi Owner')
        ->assertJsonPath('payment_link.is_owner', false);

    $this->actingAs($this->payer, 'sanctum')
        ->postJson('/api/v1/pay-links/'.$link['slug'].'/pay', ['pin' => '482915'])
        ->assertOk();

    expect(usd($this->payer))->toBe(75.0)
        ->and(usd($this->owner))->toBe(25.0);

    $this->actingAs($this->owner, 'sanctum')
        ->getJson('/api/v1/wallet/payment-links/'.$link['id'])
        ->assertOk()
        ->assertJsonPath('payment_link.status', 'paid')
        ->assertJsonPath('payment_link.collected', 25)
        ->assertJsonPath('payment_link.payments.0.payer_name', 'Mina Payer');

    // Paid once: a second payment is refused.
    $this->actingAs($this->payer, 'sanctum')
        ->postJson('/api/v1/pay-links/'.$link['slug'].'/pay', ['pin' => '482915'])
        ->assertStatus(422);
    expect(usd($this->payer))->toBe(75.0);
});

test('a fixed link is paid its own amount, whatever the app sends', function () {
    $link = makeLink($this);

    $this->actingAs($this->payer, 'sanctum')
        ->postJson('/api/v1/pay-links/'.$link['slug'].'/pay', ['pin' => '482915', 'amount' => 0.01])
        ->assertOk();

    expect(usd($this->owner))->toBe(25.0);
});

test('an any-amount link that can be reused takes several payments', function () {
    $link = makeLink($this, ['amount' => null, 'reusable' => true]);

    foreach ([10, 5] as $amount) {
        $this->actingAs($this->payer, 'sanctum')
            ->postJson('/api/v1/pay-links/'.$link['slug'].'/pay', ['pin' => '482915', 'amount' => $amount])
            ->assertOk();
    }

    expect(usd($this->owner))->toBe(15.0);
    $this->actingAs($this->owner, 'sanctum')
        ->getJson('/api/v1/wallet/payment-links')
        ->assertJsonPath('payment_links.0.payments_count', 2)
        ->assertJsonPath('payment_links.0.status', 'active');
});

test('a link that is turned off, expired, or your own cannot be paid', function () {
    $off = makeLink($this);
    $this->actingAs($this->owner, 'sanctum')
        ->postJson('/api/v1/wallet/payment-links/'.$off['id'].'/deactivate')
        ->assertJsonPath('payment_link.status', 'inactive');

    $expired = makeLink($this);
    PaymentLink::query()->whereKey($expired['id'])->update(['expires_at' => now()->subMinute()]);

    foreach ([$off, $expired] as $link) {
        $this->actingAs($this->payer, 'sanctum')
            ->postJson('/api/v1/pay-links/'.$link['slug'].'/pay', ['pin' => '482915'])
            ->assertStatus(422);
    }

    $own = makeLink($this);
    $this->owner->forceFill(['transaction_pin' => '482915'])->save();
    $this->actingAs($this->owner, 'sanctum')
        ->postJson('/api/v1/pay-links/'.$own['slug'].'/pay', ['pin' => '482915'])
        ->assertStatus(422);

    expect(usd($this->payer))->toBe(100.0);
});

test('a link needs the payer PIN and enough balance', function () {
    $link = makeLink($this, ['amount' => 500]);

    $this->actingAs($this->payer, 'sanctum')
        ->postJson('/api/v1/pay-links/'.$link['slug'].'/pay', ['pin' => '000000'])
        ->assertStatus(422);
    $this->actingAs($this->payer, 'sanctum')
        ->postJson('/api/v1/pay-links/'.$link['slug'].'/pay', ['pin' => '482915'])
        ->assertStatus(422);

    expect(usd($this->payer))->toBe(100.0)
        ->and(usd($this->owner))->toBe(0.0);
});

test('someone else cannot see or turn off your links', function () {
    $link = makeLink($this);

    $this->actingAs($this->payer, 'sanctum')->getJson('/api/v1/wallet/payment-links/'.$link['id'])->assertNotFound();
    $this->actingAs($this->payer, 'sanctum')->postJson('/api/v1/wallet/payment-links/'.$link['id'].'/deactivate')->assertNotFound();
    $this->actingAs($this->payer, 'sanctum')->getJson('/api/v1/wallet/payment-links')->assertJsonCount(0, 'payment_links');
});
