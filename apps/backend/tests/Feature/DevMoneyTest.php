<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/*
 * Money with no payment behind it exists only on a developer's machine that asked for it: a
 * local environment alone (a tunnel, a misconfigured server) is not enough.
 */

test('the wallet shortcut is shut unless explicitly allowed', function () {
    config(['app.allow_dev_money' => false]);

    $this->actingAs(User::factory()->create(), 'sanctum')
        ->postJson('/api/v1/wallet/dev/fund', ['amount' => 1000])
        ->assertNotFound();
});

test('it is shut in production even when the switch is on', function () {
    config(['app.allow_dev_money' => true]);
    app()->detectEnvironment(fn () => 'production');

    expect(App\Support\DevMoney::allowed())->toBeFalse();
});

test('on a developer machine that asked for it, the shortcut works', function () {
    config(['app.allow_dev_money' => true]);

    $this->actingAs(User::factory()->create(), 'sanctum')
        ->postJson('/api/v1/wallet/dev/fund', ['amount' => 10])
        ->assertSuccessful();
});
