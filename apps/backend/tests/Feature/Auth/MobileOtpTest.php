<?php

use App\Models\Country;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpRequest;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

/*
 * A new account's mobile number is confirmed with a code sent on WhatsApp, through NyZen's own
 * gateway. Codes are capped per number and per day, and a verified number is good for one sign-up.
 */

beforeEach(function () {
    config([
        'services.whatsapp.gateway_url' => 'http://wa.test',
        'services.whatsapp.gateway_token' => str_repeat('t', 40),
        'services.whatsapp.require_mobile_otp' => true,
        'legal.minimum_age' => 18,
    ]);
    Country::query()->delete();
    Country::query()->create(['name' => 'Bangladesh', 'code' => 'BD', 'dial_code' => '+880', 'mobile_number_digit' => 10, 'is_active' => true, 'sort_order' => 1]);

    $this->sentCodes = [];
    Http::fake(function (HttpRequest $request) {
        if (str_starts_with($request->url(), 'http://wa.test/send-otp')) {
            $this->sentCodes[] = $request->data();

            return Http::response(['ok' => true]);
        }

        return Http::response();
    });
});

function startMobileOtp($test, string $number = '1712345678')
{
    return $test->postJson('/api/v1/auth/mobile/otp/start', ['country_code' => 'BD', 'mobile_number' => $number]);
}

test('the code goes to the number on WhatsApp, and only the gateway sees it', function () {
    $response = startMobileOtp($this)->assertOk()->assertJsonPath('channel', 'whatsapp')->assertJsonMissingPath('dev_code');

    expect($this->sentCodes)->toHaveCount(1)
        ->and($this->sentCodes[0]['phone'])->toBe('8801712345678')
        ->and($this->sentCodes[0]['code'])->toMatch('/^\d{6}$/');
    Http::assertSent(fn (HttpRequest $request) => $request->hasHeader('Authorization', 'Bearer '.str_repeat('t', 40)));
    expect($response->json('sent_to'))->not->toContain('1712345');
});

test('the right code gives a proof, a wrong one five times ends it', function () {
    $id = startMobileOtp($this)->json('request_id');
    $code = $this->sentCodes[0]['code'];
    $wrong = $code === '000000' ? '111111' : '000000';

    foreach (range(1, 4) as $try) {
        $this->postJson('/api/v1/auth/mobile/otp/verify', ['request_id' => $id, 'code' => $wrong])->assertStatus(422);
    }
    $this->postJson('/api/v1/auth/mobile/otp/verify', ['request_id' => $id, 'code' => $wrong])
        ->assertStatus(422)->assertJsonPath('errors.code.0', 'Too many wrong codes. Send a new one.');
    $this->postJson('/api/v1/auth/mobile/otp/verify', ['request_id' => $id, 'code' => $code])->assertStatus(422);

    $id = startMobileOtp($this)->json('request_id');
    $this->postJson('/api/v1/auth/mobile/otp/verify', ['request_id' => $id, 'code' => $this->sentCodes[1]['code']])
        ->assertOk()
        ->assertJsonStructure(['mobile_verification_token']);
});

test('a number gets three codes per ten minutes', function () {
    foreach (range(1, 3) as $i) {
        startMobileOtp($this)->assertOk();
    }
    startMobileOtp($this)->assertStatus(422)->assertJsonValidationErrors('mobile_number');
    expect($this->sentCodes)->toHaveCount(3);
});

test('a number already on an account gets no code', function () {
    User::factory()->create(['phone' => '+8801712345678']);

    startMobileOtp($this)->assertStatus(422);
    expect($this->sentCodes)->toBeEmpty();
});

test('a number that isn’t on WhatsApp is told so', function () {
    Http::swap(new Illuminate\Http\Client\Factory);
    Http::fake(['wa.test/*' => Http::response(['error' => 'not_on_whatsapp'], 422)]);

    startMobileOtp($this)->assertStatus(422)->assertJsonPath('errors.mobile_number.0', fn ($m) => str_contains($m, 'WhatsApp'));
});

test('signing up needs the WhatsApp proof for that same number, once', function () {
    $verifiedEmail = function (string $email): string {
        $token = Str::random(64);
        Cache::put("auth:register:verification:{$token}", ['email' => $email, 'draft' => [], 'expires_at' => now()->addMinutes(10)->timestamp], now()->addMinutes(10));

        return $token;
    };
    $signup = fn (string $email, array $extra) => array_merge([
        'name' => 'Ayesha Rahman', 'first_name' => 'Ayesha', 'last_name' => 'Rahman', 'email' => $email,
        'password' => 'Secret123', 'pin' => '482915', 'registration_otp_token' => $verifiedEmail($email),
        'date_of_birth' => '1996-04-12', 'address' => '12 Lake Road', 'city' => 'Dhaka', 'state' => 'Dhaka',
        'zip' => '1212', 'accept_terms' => true, 'accept_privacy' => true,
        'country_code' => 'BD', 'mobile_number' => '1712345678',
    ], $extra);

    $this->postJson('/api/v1/auth/register', $signup('a@example.com', []))
        ->assertStatus(422)->assertJsonValidationErrors('mobile_number');

    $id = startMobileOtp($this, '1812345678')->json('request_id');
    $otherProof = $this->postJson('/api/v1/auth/mobile/otp/verify', ['request_id' => $id, 'code' => $this->sentCodes[0]['code']])
        ->json('mobile_verification_token');
    $this->postJson('/api/v1/auth/register', $signup('a@example.com', ['mobile_verification_token' => $otherProof]))
        ->assertStatus(422)->assertJsonValidationErrors('mobile_number');

    $id = startMobileOtp($this)->json('request_id');
    $proof = $this->postJson('/api/v1/auth/mobile/otp/verify', ['request_id' => $id, 'code' => $this->sentCodes[1]['code']])
        ->json('mobile_verification_token');
    $this->postJson('/api/v1/auth/register', $signup('a@example.com', ['mobile_verification_token' => $proof]))->assertCreated();

    expect(User::where('email', 'a@example.com')->value('phone'))->toBe('+8801712345678');
    expect(Cache::get('mobile-otp:verified:'.hash('sha256', $proof)))->toBeNull();
});

test('a misconfigured gateway never leaks the code — no dev_code in any failure', function () {
    // Gateway URL unset → WhatsAppGateway::configured() returns false → not_configured
    config(['services.whatsapp.gateway_url' => '', 'services.whatsapp.gateway_token' => '']);
    $response = $this->postJson('/api/v1/auth/mobile/otp/start', ['country_code' => 'BD', 'mobile_number' => '1712345678'])
        ->assertStatus(503)
        ->assertJsonMissingPath('dev_code');

    // Gateway URL set but token too short → not_configured
    config(['services.whatsapp.gateway_url' => 'http://wa.test', 'services.whatsapp.gateway_token' => 'short']);
    $this->postJson('/api/v1/auth/mobile/otp/start', ['country_code' => 'BD', 'mobile_number' => '1712345678'])
        ->assertStatus(503)
        ->assertJsonMissingPath('dev_code');

    // Gateway returns 503 unavailable → no dev_code
    config(['services.whatsapp.gateway_url' => 'http://wa.test', 'services.whatsapp.gateway_token' => str_repeat('t', 40)]);
    Http::swap(new Illuminate\Http\Client\Factory);
    Http::fake(['wa.test/*' => Http::response(['error' => 'unavailable'], 503)]);
    $this->postJson('/api/v1/auth/mobile/otp/start', ['country_code' => 'BD', 'mobile_number' => '1712345678'])
        ->assertStatus(503)
        ->assertJsonMissingPath('dev_code');
});

test('the dev_code key is structurally absent from the OTP start response shape', function () {
    $response = startMobileOtp($this)->assertOk();
    $keys = array_keys($response->json());
    expect($keys)->not->toContain('dev_code');
});
