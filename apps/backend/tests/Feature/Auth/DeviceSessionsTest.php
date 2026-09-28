<?php

use App\Models\TrustedDevice;
use App\Models\User;
use App\Support\DeviceSessions;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;

uses(RefreshDatabase::class);

/*
 * Sessions belong to a phone. The device list shows real phones, and signing one out ends all
 * of its sessions and its fingerprint key, so it can't come straight back in.
 */

beforeEach(function () {
    Http::fake();
    $this->user = User::factory()->create();
});

function phoneRequest(string $install, string $name = 'Samsung SM-A546E', string $platform = 'android'): Request
{
    return Request::create('/', 'POST', server: [
        'HTTP_X_INSTALL_ID' => $install,
        'HTTP_X_DEVICE_NAME' => $name,
        'HTTP_X_PLATFORM' => $platform,
        'HTTP_CF_IPCOUNTRY' => 'BD',
    ]);
}

function fingerprintOn($test, string $install): array
{
    $secret = Str::random(64);
    $device = TrustedDevice::query()->create([
        'user_id' => $test->user->id,
        'device_id' => (string) Str::uuid(),
        'install_id' => $install,
        'name' => 'Phone',
        'platform' => 'android',
        'secret_hash' => hash('sha256', $secret),
    ]);

    return ['device_id' => $device->device_id, 'secret' => $secret];
}

test('a sign-in records which phone it came from', function () {
    $token = DeviceSessions::issue($this->user, phoneRequest(str_repeat('a', 32)))->accessToken;

    expect($token->install_id)->toBe(str_repeat('a', 32))
        ->and($token->device_name)->toBe('Samsung SM-A546E')
        ->and($token->platform)->toBe('android')
        ->and($token->country_code)->toBe('BD');
});

test('the device list shows one row per phone, this one first', function () {
    $mine = DeviceSessions::issue($this->user, phoneRequest(str_repeat('a', 32), 'Google Pixel 8'));
    DeviceSessions::issue($this->user, phoneRequest(str_repeat('b', 32), 'iPhone', 'ios'));
    DeviceSessions::issue($this->user, phoneRequest(str_repeat('b', 32), 'iPhone', 'ios'));

    $devices = $this->withToken($mine->plainTextToken)->getJson('/api/v1/profile/active-devices')
        ->assertOk()
        ->json('devices');

    expect($devices)->toHaveCount(2)
        ->and($devices[0]['name'])->toBe('Google Pixel 8')
        ->and($devices[0]['current'])->toBeTrue()
        ->and($devices[1]['name'])->toBe('iPhone')
        ->and($devices[1]['location'])->not->toBe('');
});

test('signing a phone out ends all its sessions and its fingerprint login', function () {
    $mine = DeviceSessions::issue($this->user, phoneRequest(str_repeat('a', 32)));
    $lost = DeviceSessions::issue($this->user, phoneRequest(str_repeat('b', 32)));
    DeviceSessions::issue($this->user, phoneRequest(str_repeat('b', 32)));
    $key = fingerprintOn($this, str_repeat('b', 32));

    $this->withToken($mine->plainTextToken)
        ->postJson('/api/v1/profile/active-devices/'.$lost->accessToken->id.'/revoke')
        ->assertOk()
        ->assertJsonPath('revoked_count', 2);
    app('auth')->forgetGuards();

    expect($this->user->tokens()->where('install_id', str_repeat('b', 32))->count())->toBe(0);
    $this->postJson('/api/v1/auth/biometric', $key)->assertStatus(422);
});

test('signing out other phones keeps this one, fingerprint included', function () {
    $mine = DeviceSessions::issue($this->user, phoneRequest(str_repeat('a', 32)));
    DeviceSessions::issue($this->user, phoneRequest(str_repeat('b', 32)));
    $myKey = fingerprintOn($this, str_repeat('a', 32));
    $theirKey = fingerprintOn($this, str_repeat('b', 32));

    $this->withToken($mine->plainTextToken)->postJson('/api/v1/profile/active-devices/revoke-all')->assertOk();
    app('auth')->forgetGuards();

    expect($this->user->tokens()->pluck('install_id')->all())->toBe([str_repeat('a', 32)]);
    $this->postJson('/api/v1/auth/biometric', $theirKey)->assertStatus(422);
    $this->postJson('/api/v1/auth/biometric', $myKey)->assertOk();
});

test('junk in the phone headers is not stored', function () {
    $token = DeviceSessions::issue($this->user, phoneRequest('short', '<script>x</script>', 'toaster'))->accessToken;

    expect($token->install_id)->toBeNull()
        ->and($token->device_name)->toBe('scriptxscript')
        ->and($token->platform)->toBeNull();
});
