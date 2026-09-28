<?php

use App\Models\User;
use App\Support\DeviceSessions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * A password alone never opens an account: the email code and the PIN follow. Sessions last an
 * hour and renew with a single-use refresh token. Resetting the PIN takes the password too.
 */

beforeEach(function () {
    Http::fake();
});

test('there is no way to sign in with the password alone', function () {
    User::factory()->create(['email' => 'mina@example.com', 'password' => 'Quiet-River-42']);

    $this->postJson('/api/v1/auth/login', ['email' => 'mina@example.com', 'password' => 'Quiet-River-42'])->assertNotFound();
    $this->postJson('/api/v1/auth/login/start', ['email' => 'mina@example.com', 'password' => 'Quiet-River-42'])
        ->assertOk()
        ->assertJsonPath('next_step', 'email_otp')
        ->assertJsonMissingPath('access_token');
});

test('the old check-token lookup is gone', function () {
    $this->postJson('/api/v1/auth/check-token', ['token' => 'anything-at-all'])->assertNotFound();
});

test('a session stops working after an hour, and the refresh token renews it once', function () {
    $user = User::factory()->create();
    $session = DeviceSessions::issueWithRefresh($user, Request::create('/'));

    $this->withToken($session['access_token'])->getJson('/api/v1/auth/me')->assertOk();
    app('auth')->forgetGuards();

    $this->travel(61)->minutes();
    $this->withToken($session['access_token'])->getJson('/api/v1/auth/me')->assertUnauthorized();
    app('auth')->forgetGuards();

    $renewed = $this->postJson('/api/v1/auth/refresh', ['refresh_token' => $session['refresh_token']])
        ->assertOk()
        ->json();
    $this->withToken($renewed['access_token'])->getJson('/api/v1/auth/me')->assertOk();
    app('auth')->forgetGuards();
    $this->postJson('/api/v1/auth/refresh', ['refresh_token' => $session['refresh_token']])->assertStatus(422);
});

test('resetting the PIN needs the password as well as the email', function () {
    User::factory()->create(['email' => 'mina@example.com', 'password' => 'Quiet-River-42']);

    $this->postJson('/api/v1/auth/pin/reset/start', ['email' => 'mina@example.com'])->assertStatus(422)->assertJsonValidationErrors('password');
    $this->postJson('/api/v1/auth/pin/reset/start', ['email' => 'mina@example.com', 'password' => 'Wrong-Guess-1'])->assertStatus(422);
    $this->postJson('/api/v1/auth/pin/reset/start', ['email' => 'mina@example.com', 'password' => 'Quiet-River-42'])->assertOk();
});

test('a new PIN signs out every session', function () {
    $user = User::factory()->create(['transaction_pin' => '482915']);
    DeviceSessions::issueWithRefresh($user, Request::create('/'));
    Cache::put('auth:reset:pin:'.str_repeat('p', 40), ['user_id' => $user->id], now()->addMinutes(10));

    $this->postJson('/api/v1/auth/pin/reset/confirm', ['reset_token' => str_repeat('p', 40), 'pin' => '739184'])->assertOk();

    expect($user->tokens()->count())->toBe(0);
});

test('a failed email never shows the provider’s own error', function () {
    User::factory()->create(['email' => 'mina@example.com']);
    $this->mock(App\Services\ResendMailService::class, fn ($mock) => $mock->shouldReceive('sendOtp')->andThrow(new RuntimeException('Resend: domain nyzen.space is not verified')));

    $this->postJson('/api/v1/auth/password/reset/start', ['email' => 'mina@example.com'])
        ->assertStatus(503)
        ->assertJsonPath('message', fn ($m) => ! str_contains($m, 'Resend'));
});

test('emailed codes are spaced out and capped per address', function () {
    Http::fake();
    $this->postJson('/api/v1/auth/register/otp/start', ['email' => 'new@example.com'])->assertOk();
    $this->postJson('/api/v1/auth/register/otp/start', ['email' => 'new@example.com'])
        ->assertStatus(422)
        ->assertJsonPath('errors.email.0', fn ($m) => str_starts_with($m, 'Wait'));

    foreach (range(2, 5) as $i) {
        $this->travel(31)->seconds();
        $this->postJson('/api/v1/auth/register/otp/start', ['email' => 'new@example.com'])->assertOk();
    }
    $this->travel(31)->seconds();
    $this->postJson('/api/v1/auth/register/otp/start', ['email' => 'new@example.com'])
        ->assertStatus(422)
        ->assertJsonPath('errors.email.0', fn ($m) => str_contains($m, 'Too many codes'));
});
