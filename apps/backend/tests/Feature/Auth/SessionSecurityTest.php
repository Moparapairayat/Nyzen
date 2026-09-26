<?php

use App\Models\User;
use App\Support\TransactionPin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;

uses(RefreshDatabase::class);

/*
 * Sessions end when they should: after a password reset or change, on sign-out, and after too
 * many wrong codes or PINs.
 */

beforeEach(function () {
    Http::fake();
});

function signInWithRefresh(User $user): array
{
    $challenge = 'challenge-'.$user->id;
    Cache::put('auth:login:challenge:'.$challenge, [
        'user_id' => $user->id,
        'email' => $user->email,
        'otp_hash' => hash('sha256', '123456'),
        'email_verified' => true,
        'attempts' => 0,
        'resends' => 0,
        'expires_at' => now()->addMinutes(5)->timestamp,
    ], now()->addMinutes(5));

    return test()->postJson('/api/v1/auth/login/verify-pin', ['challenge_id' => $challenge, 'pin' => '482915'])
        ->assertOk()
        ->json();
}

test('signing in with an email code alone is not possible', function () {
    $this->postJson('/api/v1/auth/authentication', ['email' => 'someone@example.com'])->assertNotFound();
    $this->postJson('/api/v1/auth/verify-otp', ['email' => 'someone@example.com', 'token' => '123456'])->assertNotFound();
});

test('a password reset signs out every device, refresh tokens included', function () {
    $user = User::factory()->create(['transaction_pin' => '482915']);
    $session = signInWithRefresh($user);

    Cache::put('auth:reset:password:'.str_repeat('r', 40), ['user_id' => $user->id], now()->addMinutes(10));
    $this->postJson('/api/v1/auth/password/reset/confirm', [
        'reset_token' => str_repeat('r', 40),
        'password' => 'a-new-password',
    ])->assertOk();

    expect($user->tokens()->count())->toBe(0);
    $this->postJson('/api/v1/auth/refresh', ['refresh_token' => $session['refresh_token']])->assertStatus(422);
});

test('a refresh token works once, and not after signing out', function () {
    $user = User::factory()->create(['transaction_pin' => '482915']);
    $first = signInWithRefresh($user);

    $second = $this->postJson('/api/v1/auth/refresh', ['refresh_token' => $first['refresh_token']])->assertOk()->json();
    $this->postJson('/api/v1/auth/refresh', ['refresh_token' => $first['refresh_token']])->assertStatus(422);

    $this->withToken($second['access_token'])
        ->postJson('/api/v1/auth/logout', ['refresh_token' => $second['refresh_token']])
        ->assertOk();
    $this->app['auth']->forgetGuards();

    $this->postJson('/api/v1/auth/refresh', ['refresh_token' => $second['refresh_token']])->assertStatus(422);
});

test('the sign-in email code gives up after five wrong guesses', function () {
    $user = User::factory()->create();
    Cache::put('auth:login:challenge:guess', [
        'user_id' => $user->id,
        'email' => $user->email,
        'otp_hash' => hash('sha256', '123456'),
        'email_verified' => false,
        'attempts' => 0,
        'resends' => 0,
        'expires_at' => now()->addMinutes(5)->timestamp,
    ], now()->addMinutes(5));

    foreach (range(1, 5) as $guess) {
        $this->postJson('/api/v1/auth/login/verify-email-otp', ['challenge_id' => 'guess', 'code' => '00000'.$guess])
            ->assertStatus(422);
    }

    $this->postJson('/api/v1/auth/login/verify-email-otp', ['challenge_id' => 'guess', 'code' => '123456'])
        ->assertStatus(422)
        ->assertJsonPath('errors.challenge_id.0', 'Challenge is invalid or expired.');
});

test('changing the PIN shares the payment PIN lock', function () {
    $user = User::factory()->create(['transaction_pin' => '482915']);
    RateLimiter::clear('transaction-pin:'.$user->id);

    foreach (range(1, TransactionPin::MAX_ATTEMPTS) as $guess) {
        $this->actingAs($user, 'sanctum')
            ->postJson('/api/v1/auth/security/change-pin', ['current_pin' => '00000'.$guess, 'new_pin' => '111111'])
            ->assertStatus(422);
    }

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/auth/security/change-pin', ['current_pin' => '482915', 'new_pin' => '111111'])
        ->assertStatus(422)
        ->assertJsonPath('errors.current_pin.0', fn ($message) => str_starts_with($message, 'Too many wrong PINs'));
});

test('a reserved username cannot be taken by changing the profile', function () {
    App\Models\UsernameReservation::query()->create(['username' => 'support', 'reason' => 'staff', 'is_active' => true]);
    $user = User::factory()->create(['username' => 'someone']);

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/profile-setting', ['username' => 'support'])
        ->assertStatus(422);

    expect($user->fresh()->username)->toBe('someone');
});

test('a log-in code that could not be sent is not reported as sent', function () {
    $user = User::factory()->create(['email' => 'mina@example.com', 'password' => 'Secret123']);
    $this->mock(App\Services\ResendMailService::class, fn ($mock) => $mock->shouldReceive('sendOtp')->andThrow(new RuntimeException('Resend is down')));

    $this->postJson('/api/v1/auth/login/start', ['email' => $user->email, 'password' => 'Secret123'])
        ->assertStatus(503)
        ->assertJsonMissingPath('challenge_id');
});
