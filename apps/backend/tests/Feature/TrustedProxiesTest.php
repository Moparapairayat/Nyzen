<?php

use App\Support\TrustedProxies;
use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

/*
 * Behind Cloudflare the visitor's address comes in X-Forwarded-For. It is believed only when the
 * request really came from Cloudflare, so nobody can make up an address to dodge rate limits.
 */

beforeEach(function () {
    Route::get('/_test/whoami', fn (Request $request) => [
        'ip' => $request->ip(),
        'secure' => $request->isSecure(),
        'host' => $request->getHost(),
    ]);
});

afterEach(fn () => TrustProxies::flushState());

function trustFrom(string $setting): void
{
    TrustProxies::flushState();
    config(['proxies.trusted' => $setting]);
    TrustedProxies::apply();
}

function askFrom(string $peer, array $headers = [])
{
    return test()->withServerVariables(['REMOTE_ADDR' => $peer])->withHeaders($headers)->getJson('/_test/whoami');
}

it('reads the visitor address when the request comes through Cloudflare', function () {
    trustFrom('cloudflare');

    askFrom('172.70.1.10', ['X-Forwarded-For' => '103.4.145.9', 'X-Forwarded-Proto' => 'https'])
        ->assertJson(['ip' => '103.4.145.9', 'secure' => true]);
});

it('ignores a forged address sent by someone who is not Cloudflare', function () {
    trustFrom('cloudflare');

    askFrom('203.0.113.50', ['X-Forwarded-For' => '1.2.3.4'])->assertJson(['ip' => '203.0.113.50']);
});

it('keeps the real address when a visitor forges X-Forwarded-For through Cloudflare', function () {
    trustFrom('cloudflare');

    // Cloudflare appends the address it saw, so the right-most entry is the real one.
    askFrom('2606:4700:10::ac43:1', ['X-Forwarded-For' => '9.9.9.9, 103.4.145.9'])->assertJson(['ip' => '103.4.145.9']);
});

it('never takes the host from a forwarded header', function () {
    trustFrom('cloudflare');

    expect(askFrom('172.70.1.10', ['X-Forwarded-Host' => 'evil.example'])->json('host'))->not->toBe('evil.example');
});

it('trusts nobody when nothing is set', function () {
    trustFrom('');

    askFrom('172.70.1.10', ['X-Forwarded-For' => '103.4.145.9'])->assertJson(['ip' => '172.70.1.10']);
});

it('expands the cloudflare keyword and keeps extra addresses', function () {
    expect(TrustedProxies::resolve('cloudflare, 10.0.0.1', ['1.1.1.0/24']))->toBe(['1.1.1.0/24', '10.0.0.1'])
        ->and(TrustedProxies::resolve('10.0.0.1,*', ['1.1.1.0/24']))->toBe(['*'])
        ->and(TrustedProxies::resolve(' ', ['1.1.1.0/24']))->toBe([]);
});
