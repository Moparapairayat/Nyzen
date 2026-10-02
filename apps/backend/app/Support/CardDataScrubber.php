<?php

namespace App\Support;

/**
 * Card numbers, security codes and PINs never rest in our database. The card partner's answers
 * are kept for reference with those taken out, at any depth; the last four digits and the expiry
 * stay, as the app shows them.
 */
final class CardDataScrubber
{
    private const SECRET_KEYS = [
        'card_number', 'cardnumber', 'card_no', 'number', 'pan', 'full_pan',
        'cvv', 'cvv2', 'cvc', 'cvc2', 'security_code', 'pin', 'card_pin',
        'card_number_url', 'cvv_url',
    ];

    /**
     * @param  array<mixed>  $data
     * @return array<mixed>
     */
    public static function scrub(array $data): array
    {
        $clean = [];
        foreach ($data as $key => $value) {
            if (is_string($key) && in_array(strtolower($key), self::SECRET_KEYS, true)) {
                continue;
            }
            $clean[$key] = is_array($value) ? self::scrub($value) : $value;
        }

        return $clean;
    }

    /** Whether anything secret is still in there. */
    public static function holdsSecrets(mixed $data): bool
    {
        if (! is_array($data)) {
            return false;
        }

        return self::scrub($data) !== $data;
    }
}
