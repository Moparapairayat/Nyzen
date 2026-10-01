<?php

namespace App\Support\Money;

use InvalidArgumentException;

/**
 * ISO 4217 minor-unit exponents.
 *
 * These are facts about the currencies, not product configuration: which
 * currencies NyZen actually offers lives in the `currencies` table. Money needs
 * the exponent without a database round trip, so it comes from here.
 */
final class IsoCurrencies
{
    /** @var array<string, int> */
    private const EXPONENTS = [
        'AED' => 2, 'AUD' => 2, 'BDT' => 2, 'BHD' => 3, 'BRL' => 2, 'CAD' => 2, 'CHF' => 2,
        'CNY' => 2, 'CZK' => 2, 'DKK' => 2, 'EGP' => 2, 'EUR' => 2, 'GBP' => 2, 'GHS' => 2,
        'HKD' => 2, 'HUF' => 2, 'IDR' => 2, 'ILS' => 2, 'INR' => 2, 'JOD' => 3, 'JPY' => 0,
        'KES' => 2, 'KRW' => 0, 'KWD' => 3, 'LKR' => 2, 'MAD' => 2, 'MXN' => 2, 'MYR' => 2,
        'NGN' => 2, 'NOK' => 2, 'NPR' => 2, 'NZD' => 2, 'OMR' => 3, 'PHP' => 2, 'PKR' => 2,
        'PLN' => 2, 'QAR' => 2, 'RON' => 2, 'SAR' => 2, 'SEK' => 2, 'SGD' => 2, 'THB' => 2,
        'TND' => 3, 'TRY' => 2, 'TWD' => 2, 'TZS' => 2, 'UGX' => 0, 'USD' => 2, 'VND' => 0,
        'XAF' => 0, 'XOF' => 0, 'ZAR' => 2,
        // Not ISO 4217: the TRON dollar stablecoin, kept to the cent like the dollar it tracks.
        'USDT' => 2,
    ];

    public static function exponent(string $currency): int
    {
        $code = self::normalize($currency);
        if (! array_key_exists($code, self::EXPONENTS)) {
            throw new InvalidArgumentException("Unknown currency [{$currency}].");
        }

        return self::EXPONENTS[$code];
    }

    public static function isKnown(string $currency): bool
    {
        return array_key_exists(self::normalize($currency), self::EXPONENTS);
    }

    public static function normalize(string $currency): string
    {
        return strtoupper(trim($currency));
    }
}
