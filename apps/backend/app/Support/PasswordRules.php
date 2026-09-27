<?php

namespace App\Support;

use Closure;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rules\Password;

/**
 * The one password rule, for signing up, resetting and changing a password: 8 or more
 * characters with upper and lower case letters and a number, not one that has turned up in a
 * data breach, and no longer than bcrypt reads (72 bytes; past that, the rest would be ignored).
 */
class PasswordRules
{
    public const MAX_BYTES = 72;

    /** A bcrypt hash of nothing anyone will type, checked when there is no account to check against. */
    private const DECOY_HASH = '$2y$12$7TB2djD8sRDpGgr4dUPU..rADp1ykxqkL7mzX//Hgydy1t88oqxSq';

    /**
     * @return array<int, mixed>
     */
    public static function rules(bool $required = true): array
    {
        $rule = Password::min(8)->mixedCase()->numbers();
        if (config('auth.password_breach_check', true)) {
            // Only the first five characters of the password's SHA-1 leave the server.
            $rule->uncompromised();
        }

        return [
            $required ? 'required' : 'nullable',
            'string',
            function (string $attribute, mixed $value, Closure $fail): void {
                if (is_string($value) && strlen($value) > self::MAX_BYTES) {
                    $fail('Use a password of at most '.self::MAX_BYTES.' characters.');
                }
            },
            $rule,
        ];
    }

    /**
     * Checks a password against an account, taking the same time whether the account exists or
     * not, so the answer's speed doesn't tell anyone which emails have an account.
     */
    public static function matches(?string $plain, ?string $hash): bool
    {
        if ($hash === null || $hash === '') {
            Hash::check((string) $plain, self::DECOY_HASH);

            return false;
        }

        return Hash::check((string) $plain, $hash);
    }
}
