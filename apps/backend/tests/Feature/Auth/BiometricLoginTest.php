<?php

use App\Models\TrustedDevice;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Fingerprint login: a phone gets a secret it keeps behind the fingerprint, and that secret, not
 * a stored session, signs the person in, even after they signed out.
 */

beforeEach(function () {
    Http::fake();
    Cache::flush();
    $this->user = User::factory()->create(['name' => 'Mina Rahman']);
});

function enrol($test, ?User $user = null): array
{
    return $test->actingAs($user ?? $test->user, 'sanctum')
        ->postJson('/api/v1/auth/devices', ['name' => 'vivo V2120', 'platform' => 'android'])
        ->assertCreated()
        ->json();
}

function fingerprintLogin($test, array $device)
{
    app('auth')->forgetGuards();

    return $test->postJson('/api/v1/auth/biometric', ['device_id' => $device['device_id'], 'secret' => $device['secret']]);
}

test('a phone turned on for fingerprint logs in, even after signing out', function () {
    $device = enrol($this);
    expect($this->user->fresh()->biometric_enabled)->toBeTrue();

    $token = fingerprintLogin($this, $device)->assertOk()->assertJsonPath('user.id', $this->user->id)->json('access_token');
    $this->withToken($token)->postJson('/api/v1/auth/logout')->assertOk();

    fingerprintLogin($this, $device)->assertOk();
    expect(TrustedDevice::query()->first()->last_used_at)->not->toBeNull();
});

test('the owner is told when fingerprint login is turned on', function () {
    enrol($this);

    expect(App\Models\UserNotification::query()->where('user_id', $this->user->id)->get()->pluck('meta.type'))
        ->toContain('trusted_device_added');
});

test('a wrong secret is refused, and five of them remove the phone', function () {
    $device = enrol($this);
    $wrong = ['device_id' => $device['device_id'], 'secret' => str_repeat('x', 64)];

    foreach (range(1, 5) as $attempt) {
        fingerprintLogin($this, $wrong)->assertStatus(422);
    }

    fingerprintLogin($this, $device)->assertStatus(422);
    expect(TrustedDevice::query()->active()->count())->toBe(0);
});

test('changing the password ends fingerprint login on every phone', function () {
    $this->user->forceFill(['password' => 'OldSecret1'])->save();
    $device = enrol($this);

    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/auth/security/change-password', ['current_password' => 'OldSecret1', 'new_password' => 'NewSecret2'])
        ->assertOk();

    fingerprintLogin($this, $device)->assertStatus(422);
    expect($this->user->fresh()->biometric_enabled)->toBeFalse();
});

test('a phone can be removed, and only by its owner', function () {
    $device = enrol($this);
    $other = User::factory()->create();

    $this->actingAs($other, 'sanctum')->deleteJson('/api/v1/auth/devices/'.$device['device_id'])->assertNotFound();

    $this->actingAs($this->user, 'sanctum')->getJson('/api/v1/auth/devices')->assertJsonCount(1, 'devices')
        ->assertJsonPath('devices.0.name', 'vivo V2120')
        ->assertJsonMissingPath('devices.0.secret_hash');
    $this->actingAs($this->user, 'sanctum')->deleteJson('/api/v1/auth/devices/'.$device['device_id'])->assertOk();

    fingerprintLogin($this, $device)->assertStatus(422);
    expect($this->user->fresh()->biometric_enabled)->toBeFalse();
});

test('turning it on again from the same phone replaces that phone, and there is a limit', function () {
    $first = enrol($this);
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/auth/devices', ['name' => 'vivo V2120', 'platform' => 'android', 'device_id' => $first['device_id']])
        ->assertCreated();
    expect(TrustedDevice::query()->active()->count())->toBe(1);

    foreach (range(2, TrustedDevice::MAX_PER_USER) as $phone) {
        enrol($this);
    }
    $this->actingAs($this->user, 'sanctum')
        ->postJson('/api/v1/auth/devices', ['name' => 'One too many', 'platform' => 'ios'])
        ->assertStatus(422);
});

test('a closed account cannot log in with a fingerprint', function () {
    $device = enrol($this);
    $this->user->forceFill(['account_status' => 'disabled'])->save();

    fingerprintLogin($this, $device)->assertForbidden();
});
