<?php

namespace App\Support;

use Illuminate\Http\Request;
use MaxMind\Db\Reader;
use Throwable;

/**
 * The country a request comes from, going by its internet address. Only a guess to preselect a
 * country; nothing is decided by it. Gives null when there is no way to tell.
 */
class GeoCountry
{
    public static function fromRequest(Request $request): ?string
    {
        // Cloudflare already looked it up. XX means unknown, T1 means Tor.
        $header = self::isoCode($request->header('CF-IPCountry'));
        if ($header !== null && ! in_array($header, ['XX', 'T1'], true)) {
            return $header;
        }

        return self::fromIp((string) $request->ip());
    }

    public static function fromIp(string $ip): ?string
    {
        // Local and private addresses (a phone on the office Wi-Fi) say nothing about a country.
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false) {
            return null;
        }

        $database = (string) config('services.geoip.database');
        if ($database === '' || ! is_file($database)) {
            return null;
        }

        try {
            $reader = new Reader($database);
            try {
                $record = $reader->get($ip);
            } finally {
                $reader->close();
            }
        } catch (Throwable) {
            return null;
        }

        return self::isoCode($record['country']['iso_code'] ?? $record['registered_country']['iso_code'] ?? null);
    }

    private static function isoCode(mixed $value): ?string
    {
        $code = strtoupper(trim((string) $value));

        return preg_match('/^[A-Z]{2}$/', $code) === 1 ? $code : null;
    }
}
