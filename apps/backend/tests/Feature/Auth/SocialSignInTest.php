<?php

use App\Models\SocialAccount;
use App\Models\User;
use Firebase\JWT\JWT;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Signing in with Google or Apple: the token is checked against the provider's own keys, a known
 * person goes on to their PIN (the provider vouches for the email, not for who holds the phone),
 * and someone new carries on signing up without an email code or password.
 */

beforeEach(function () {
    config(['services.social.google_client_ids' => 'nyzen-web.apps.googleusercontent.com', 'legal.minimum_age' => 18]);
    Cache::flush();

    // A test signing key (a fixture, never used anywhere else) stands in for Google's, published
    // the way Google publishes its keys.
    $this->privateKey = file_get_contents(base_path('tests/Fixtures/social-signing-key.pem'));
    $details = openssl_pkey_get_details(openssl_pkey_get_private($this->privateKey))['rsa'];
    $b64 = fn (string $raw) => rtrim(strtr(base64_encode($raw), '+/', '-_'), '=');
    Http::fake([
        'www.googleapis.com/oauth2/v3/certs' => Http::response(['keys' => [[
            'kty' => 'RSA', 'alg' => 'RS256', 'use' => 'sig', 'kid' => 'test-key',
            'n' => $b64($details['n']), 'e' => $b64($details['e']),
        ]]]),
        '*' => Http::response(),
    ]);

    $this->googleToken = fn (array $claims = []) => JWT::encode(array_merge([
        'iss' => 'https://accounts.google.com',
        'aud' => 'nyzen-web.apps.googleusercontent.com',
        'sub' => 'google-123',
        'email' => 'ayesha@example.com',
        'email_verified' => true,
        'given_name' => 'Ayesha',
        'family_name' => 'Rahman',
        'iat' => time(),
        'exp' => time() + 600,
    ], $claims), $this->privateKey, 'RS256', 'test-key');
});

test('someone new continues signing up with a verified email and no password', function () {
    $started = $this->postJson('/api/v1/auth/social', ['provider' => 'google', 'id_token' => ($this->googleToken)()])
        ->assertOk()
        ->assertJsonPath('status', 'new_account')
        ->assertJsonPath('email', 'ayesha@example.com')
        ->assertJsonPath('first_name', 'Ayesha')
        ->json();

    $this->postJson('/api/v1/auth/register', [
        'name' => 'Ayesha Rahman',
        'email' => 'ayesha@example.com',
        'pin' => '482915',
        'registration_otp_token' => $started['registration_otp_token'],
        'date_of_birth' => '1996-04-12',
        'accept_terms' => true,
        'accept_privacy' => true,
    ])->assertCreated();

    $user = User::query()->where('email', 'ayesha@example.com')->firstOrFail();
    expect(SocialAccount::query()->where('user_id', $user->id)->value('provider_user_id'))->toBe('google-123');

    // Next time, the same Google account goes straight to the PIN, and the PIN signs them in.
    $challenge = $this->postJson('/api/v1/auth/social', ['provider' => 'google', 'id_token' => ($this->googleToken)()])
        ->assertOk()
        ->assertJsonPath('status', 'pin_required')
        ->assertJsonMissingPath('access_token')
        ->json('challenge_id');

    $this->postJson('/api/v1/auth/login/verify-pin', ['challenge_id' => $challenge, 'pin' => '000000'])->assertStatus(422);
    $this->postJson('/api/v1/auth/login/verify-pin', ['challenge_id' => $challenge, 'pin' => '482915'])
        ->assertOk()
        ->assertJsonStructure(['access_token', 'refresh_token', 'user']);
});

test('an email that already has an account is linked, then asks for the PIN', function () {
    $user = User::factory()->create(['email' => 'ayesha@example.com', 'transaction_pin' => '482915']);

    $challenge = $this->postJson('/api/v1/auth/social', ['provider' => 'google', 'id_token' => ($this->googleToken)()])
        ->assertOk()
        ->assertJsonPath('status', 'pin_required')
        ->json('challenge_id');
    $this->postJson('/api/v1/auth/login/verify-pin', ['challenge_id' => $challenge, 'pin' => '482915'])
        ->assertOk()
        ->assertJsonPath('user.id', $user->id);

    expect(SocialAccount::query()->where('user_id', $user->id)->exists())->toBeTrue();
});

test('the linked account signs in even after the email changes on Google', function () {
    $user = User::factory()->create(['email' => 'old@example.com']);
    SocialAccount::query()->create(['user_id' => $user->id, 'provider' => 'google', 'provider_user_id' => 'google-123']);

    $this->postJson('/api/v1/auth/social', ['provider' => 'google', 'id_token' => ($this->googleToken)(['email' => 'new@example.com'])])
        ->assertOk()
        ->assertJsonPath('status', 'pin_required')
        ->assertJsonPath('email', 'old@example.com');
});

test('a token for another app, from another issuer, expired, unverified or forged is refused', function () {
    $bad = [
        ($this->googleToken)(['aud' => 'someone-elses-app']),
        ($this->googleToken)(['iss' => 'https://evil.example.com']),
        ($this->googleToken)(['exp' => time() - 3600]),
        ($this->googleToken)(['email_verified' => false]),
        ($this->googleToken)().'x',
    ];

    foreach ($bad as $token) {
        $this->postJson('/api/v1/auth/social', ['provider' => 'google', 'id_token' => $token])->assertStatus(422);
    }
    expect(User::query()->count())->toBe(0);
});

test('a closed account cannot sign in with Google', function () {
    User::factory()->create(['email' => 'ayesha@example.com', 'account_status' => 'disabled']);

    $this->postJson('/api/v1/auth/social', ['provider' => 'google', 'id_token' => ($this->googleToken)()])->assertForbidden();
});

test('signing up without Google or Apple still needs a password', function () {
    Cache::put('auth:register:verification:'.str_repeat('v', 64), ['email' => 'plain@example.com', 'draft' => []], now()->addMinutes(10));

    $this->postJson('/api/v1/auth/register', [
        'name' => 'Plain Person',
        'email' => 'plain@example.com',
        'registration_otp_token' => str_repeat('v', 64),
        'accept_terms' => true,
        'accept_privacy' => true,
    ])->assertStatus(422)->assertJsonValidationErrors(['password']);
});
