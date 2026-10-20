<?php

namespace App\Support;

use Illuminate\Http\Middleware\TrustProxies;
use Illuminate\Http\Request;

/**
 * Tells Laravel which proxies may report the visitor's real address, from config/proxies.php.
 *
 * Only the visitor's address and whether they came over https are believed. The host is not:
 * a forged X-Forwarded-Host would otherwise end up in the links the app writes, such as the
 * one in a password reset email.
 */
class TrustedProxies
{
    public const HEADERS = Request::HEADER_X_FORWARDED_FOR | Request::HEADER_X_FORWARDED_PROTO;

    public static function apply(): void
    {
        $proxies = self::resolve((string) config('proxies.trusted', ''), (array) config('proxies.cloudflare', []));
        if ($proxies === []) {
            return;
        }

        TrustProxies::at($proxies === ['*'] ? '*' : $proxies);
        TrustProxies::withHeaders(self::HEADERS);
    }

    /**
     * "cloudflare,10.0.0.1" → Cloudflare's ranges plus 10.0.0.1.
     *
     * @param  list<string>  $cloudflare
     * @return list<string>
     */
    public static function resolve(string $setting, array $cloudflare): array
    {
        $proxies = [];
        foreach (explode(',', $setting) as $entry) {
            $entry = trim($entry);
            if ($entry === '') {
                continue;
            }
            if ($entry === '*') {
                return ['*'];
            }
            array_push($proxies, ...(strtolower($entry) === 'cloudflare' ? $cloudflare : [$entry]));
        }

        return array_values(array_unique($proxies));
    }
}
