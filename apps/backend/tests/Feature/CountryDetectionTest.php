<?php

use App\Models\Country;
use App\Support\GeoCountry;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/*
 * Sign-up preselects the country the person is most likely in, guessed from their internet
 * address without asking for their location.
 */

beforeEach(function () {
    Country::query()->delete();
    foreach ([['Bangladesh', 'BD', '+880'], ['United Kingdom', 'GB', '+44']] as $i => [$name, $code, $dial]) {
        Country::query()->create(['name' => $name, 'code' => $code, 'dial_code' => $dial, 'mobile_number_digit' => 10, 'is_active' => true, 'sort_order' => $i]);
    }
});

test('the country from Cloudflare is passed on and preselected', function () {
    $this->getJson('/api/v1/countries', ['CF-IPCountry' => 'gb'])
        ->assertOk()
        ->assertJsonPath('detected_country_code', 'GB')
        ->assertJsonPath('selected_country_code', 'GB');
});

test('an unknown, Tor or unlisted country is not reported', function (string $header) {
    $this->getJson('/api/v1/countries', ['CF-IPCountry' => $header])
        ->assertOk()
        ->assertJsonPath('detected_country_code', null)
        ->assertJsonPath('selected_country_code', 'BD');
})->with(['XX', 'T1', 'FR']);

test('a country the app asks for still wins', function () {
    $this->getJson('/api/v1/countries?selected_country_code=bd', ['CF-IPCountry' => 'GB'])
        ->assertJsonPath('selected_country_code', 'BD')
        ->assertJsonPath('detected_country_code', 'GB');
});

test('a country the team stopped offering is not reported', function () {
    Country::query()->where('code', 'GB')->update(['is_active' => false]);

    $this->getJson('/api/v1/countries', ['CF-IPCountry' => 'GB'])
        ->assertOk()
        ->assertJsonPath('countries', [['id' => 1, 'name' => 'Bangladesh', 'code' => 'BD', 'dial_code' => '+880', 'mobile_number_digit' => 10]])
        ->assertJsonPath('detected_country_code', null)
        ->assertJsonPath('selected_country_code', 'BD');
});

test('private addresses and a missing database give no guess', function () {
    config(['services.geoip.database' => storage_path('app/geoip/missing.mmdb')]);

    expect(GeoCountry::fromIp('192.168.76.159'))->toBeNull()
        ->and(GeoCountry::fromIp('127.0.0.1'))->toBeNull()
        ->and(GeoCountry::fromIp('8.8.8.8'))->toBeNull();
});
