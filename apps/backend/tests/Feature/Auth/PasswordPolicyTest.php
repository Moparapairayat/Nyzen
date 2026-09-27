<?php

use App\Models\User;
use App\Support\PasswordRules;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\RateLimiter;

uses(RefreshDatabase::class);

/*
 * One password rule everywhere a password is set: long enough, mixed case with a number, not
 * from a data breach, and no longer than bcrypt reads. Changing it takes the old one, a new one,
 * and only a few tries.
 */

beforeEach(function () {
    // Every outside call answers OK, except the breach check, which answers what a test sets.
    $this->breachAnswer = null;
    Http::fake(fn ($request) => str_contains($request->url(), 'pwnedpasswords.com') && $this->breachAnswer
        ? ($this->breachAnswer)($request)
        : Http::response());
});

function resetWith(string $password)
{
    $token = str_repeat('r', 40);
    Cache::put('auth:reset:password:'.$token, ['user_id' => User::factory()->create()->id], now()->addMinutes(10));

    return test()->postJson('/api/v1/auth/password/reset/confirm', ['reset_token' => $token, 'password' => $password]);
}

test('weak passwords are turned away by the server, not only the app', function (string $weak) {
    resetWith($weak)->assertStatus(422)->assertJsonValidationErrors('password');
})->with([
    'too short' => 'Ab1defg',
    'no capital' => 'password123',
    'no small letter' => 'PASSWORD123',
    'no number' => 'Passwordxyz',
]);

test('a strong password is accepted', function () {
    resetWith('Quiet-River-42')->assertOk();
});

test('a password longer than bcrypt reads is turned away', function () {
    resetWith('Aa1'.str_repeat('x', 70))->assertStatus(422)->assertJsonValidationErrors('password');
});

test('a password from a data breach is turned away', function () {
    config(['auth.password_breach_check' => true]);
    $sha = strtoupper(sha1('Password123'));
    $this->breachAnswer = fn ($request) => str_ends_with($request->url(), '/range/'.substr($sha, 0, 5))
        ? Http::response(substr($sha, 5).":52000\r\n")
        : Http::response('');

    resetWith('Password123')->assertStatus(422)->assertJsonValidationErrors('password');
});

test('if the breach check is down, a good password still goes through', function () {
    config(['auth.password_breach_check' => true]);
    $this->breachAnswer = fn () => Http::response('', 503);

    resetWith('Quiet-River-42')->assertOk();
});

test('a new password must differ from the current one, on both change routes', function (string $route, string $current) {
    $user = User::factory()->create(['password' => 'Quiet-River-42']);

    $this->actingAs($user, 'sanctum')
        ->postJson($route, ['current_password' => 'Quiet-River-42', 'new_password' => 'Quiet-River-42'])
        ->assertStatus(422)
        ->assertJsonValidationErrors('new_password');

    $this->actingAs($user, 'sanctum')
        ->postJson($route, ['current_password' => 'Quiet-River-42', 'new_password' => 'weak'])
        ->assertStatus(422)
        ->assertJsonValidationErrors('new_password');
})->with([
    ['/api/v1/auth/security/change-password', 'security'],
    ['/api/v1/change-password', 'profile'],
]);

test('guessing the current password stops after five tries', function () {
    $user = User::factory()->create(['password' => 'Quiet-River-42']);
    RateLimiter::clear('pw-change:'.$user->id);

    foreach (range(1, 5) as $guess) {
        $this->actingAs($user, 'sanctum')
            ->postJson('/api/v1/change-password', ['current_password' => 'Wrong-Guess-'.$guess, 'new_password' => 'Brand-New-Pass-9'])
            ->assertStatus(422);
    }

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/auth/security/change-password', ['current_password' => 'Quiet-River-42', 'new_password' => 'Brand-New-Pass-9'])
        ->assertStatus(429);
});

test('signing in with an unknown email and a wrong password look the same', function () {
    User::factory()->create(['email' => 'mina@example.com', 'password' => 'Quiet-River-42']);

    $unknown = $this->postJson('/api/v1/auth/login/start', ['email' => 'nobody@example.com', 'password' => 'Quiet-River-42']);
    $wrong = $this->postJson('/api/v1/auth/login/start', ['email' => 'mina@example.com', 'password' => 'Not-The-One-1']);

    $unknown->assertStatus(422);
    $wrong->assertStatus(422);
    expect($unknown->json('errors'))->toBe($wrong->json('errors'));
    expect(PasswordRules::matches('anything', null))->toBeFalse();
});

test('sign-up can check a password before going on, without storing it', function () {
    $this->postJson('/api/v1/auth/password/check', ['password' => 'Quiet-River-42'])->assertOk()->assertJson(['ok' => true]);
    $this->postJson('/api/v1/auth/password/check', ['password' => 'password'])->assertStatus(422)->assertJsonValidationErrors('password');
});

test('changing the password signs out other phones and emails the account', function () {
    config(['services.resend.key' => 're_test']);
    $user = User::factory()->create(['password' => 'Quiet-River-42']);
    $user->createToken('other-phone');

    $this->actingAs($user, 'sanctum')
        ->postJson('/api/v1/auth/security/change-password', ['current_password' => 'Quiet-River-42', 'new_password' => 'Brand-New-Pass-9'])
        ->assertOk();

    expect($user->tokens()->count())->toBe(0)
        ->and(Hash::check('Brand-New-Pass-9', $user->fresh()->password))->toBeTrue();
    Http::assertSent(fn ($request) => str_contains($request->url(), 'resend.com')
        && ($request['subject'] ?? '') === 'Your NyZen password was changed');
});
