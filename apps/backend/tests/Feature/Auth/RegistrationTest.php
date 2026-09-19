<?php

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

beforeEach(function () {
    // Welcome mail and push go nowhere in tests.
    Http::fake();
    config(['legal.terms_version' => 'terms-v3', 'legal.privacy_version' => 'privacy-v2', 'legal.minimum_age' => 18]);

    $this->email = 'ayesha@example.com';
    // A verified email, as the email-code step leaves it.
    $this->verifiedToken = function (string $email): string {
        $token = Str::random(64);
        Cache::put("auth:register:verification:{$token}", ['email' => $email, 'draft' => [], 'expires_at' => now()->addMinutes(10)->timestamp], now()->addMinutes(10));

        return $token;
    };
    $this->signup = fn (array $overrides = []) => array_merge([
        'name' => 'Ayesha Rahman',
        'first_name' => 'Ayesha',
        'last_name' => 'Rahman',
        'email' => $this->email,
        'password' => 'Secret123',
        'pin' => '482915',
        'registration_otp_token' => ($this->verifiedToken)($this->email),
        'date_of_birth' => '1996-04-12',
        'address' => '12 Lake Road',
        'city' => 'Dhaka',
        'state' => 'Dhaka Division',
        'zip' => '1212',
        'accept_terms' => true,
        'accept_privacy' => true,
    ], $overrides);
});

test('a new account keeps the date of birth, address and the legal versions agreed to', function () {
    $this->postJson('/api/v1/auth/register', ($this->signup)())
        ->assertCreated()
        ->assertJsonPath('user.date_of_birth', '1996-04-12')
        ->assertJsonStructure(['access_token', 'user']);

    $user = User::where('email', $this->email)->firstOrFail();
    expect($user->date_of_birth->format('Y-m-d'))->toBe('1996-04-12')
        ->and($user->address)->toBe('12 Lake Road')
        ->and($user->city)->toBe('Dhaka')
        ->and($user->state)->toBe('Dhaka Division')
        ->and($user->zip)->toBe('1212')
        ->and($user->terms_version)->toBe('terms-v3')
        ->and($user->privacy_version)->toBe('privacy-v2')
        ->and($user->terms_accepted_at)->not->toBeNull()
        ->and($user->privacy_accepted_at)->not->toBeNull();
});

test('someone under the minimum age cannot open an account', function () {
    $tooYoung = now()->subYears(18)->addDay()->toDateString();

    $this->postJson('/api/v1/auth/register', ($this->signup)(['date_of_birth' => $tooYoung]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['date_of_birth']);

    expect(User::where('email', $this->email)->exists())->toBeFalse();
});

test('an account is not opened without accepting both the terms and the privacy policy', function () {
    $this->postJson('/api/v1/auth/register', ($this->signup)(['accept_terms' => false]))
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['accept_terms']);

    $signup = ($this->signup)();
    unset($signup['accept_privacy']);
    $this->postJson('/api/v1/auth/register', $signup)
        ->assertUnprocessable()
        ->assertJsonValidationErrors(['accept_privacy']);

    expect(User::where('email', $this->email)->exists())->toBeFalse();
});

test('an unfinished sign-up comes back after the email code, and stays private until then', function () {
    $this->postJson('/api/v1/auth/register/draft/update', [
        'registration_otp_token' => ($this->verifiedToken)($this->email),
        'first_name' => 'Ayesha',
        'last_name' => 'Rahman',
        'date_of_birth' => '1996-04-12',
        'address' => '12 Lake Road',
        'city' => 'Dhaka',
    ])->assertOk()->assertJsonPath('draft.date_of_birth', '1996-04-12');

    // Anyone can ask about an email, so the answer holds no details.
    $this->postJson('/api/v1/auth/email/check', ['email' => $this->email])
        ->assertOk()
        ->assertJsonPath('draft_exists', true)
        ->assertJsonPath('draft', null);

    // Proving the email with a fresh code brings the details back.
    Cache::put('auth:otp:register:req-1', [
        'email' => $this->email,
        'user_id' => null,
        'code_hash' => hash('sha256', '123456'),
        'attempts' => 0,
        'max_attempts' => 5,
        'expires_at' => now()->addMinutes(5)->timestamp,
        'draft' => ['first_name' => null, 'country' => 'BD'],
    ], now()->addMinutes(5));

    $verified = $this->postJson('/api/v1/auth/register/otp/verify', [
        'request_id' => 'req-1',
        'email' => $this->email,
        'email_token' => '123456',
    ])->assertOk()
        ->assertJsonPath('draft.first_name', 'Ayesha')
        ->assertJsonPath('draft.date_of_birth', '1996-04-12')
        ->assertJsonPath('draft.address', '12 Lake Road')
        ->assertJsonPath('draft.city', 'Dhaka');

    // Finishing without re-sending the details still keeps them.
    $signup = ($this->signup)(['registration_otp_token' => $verified->json('verification_token')]);
    unset($signup['date_of_birth'], $signup['address'], $signup['city'], $signup['state'], $signup['zip']);
    $this->postJson('/api/v1/auth/register', $signup)->assertCreated();

    $user = User::where('email', $this->email)->firstOrFail();
    expect($user->date_of_birth->format('Y-m-d'))->toBe('1996-04-12')
        ->and($user->address)->toBe('12 Lake Road');

    // The finished sign-up is no longer offered for resuming.
    expect(Cache::has('auth:register:draft:'.hash('sha256', $this->email)))->toBeFalse();
});

test('starting over forgets the saved sign-up', function () {
    $this->postJson('/api/v1/auth/register/draft/update', [
        'registration_otp_token' => ($this->verifiedToken)($this->email),
        'first_name' => 'Ayesha',
    ])->assertOk();

    $this->postJson('/api/v1/auth/register/draft/reset', ['email' => $this->email])->assertOk();

    $this->postJson('/api/v1/auth/register/draft/status', ['email' => $this->email])
        ->assertOk()
        ->assertJsonPath('draft_exists', false);
});
