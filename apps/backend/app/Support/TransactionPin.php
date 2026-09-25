<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Validation\ValidationException;

/**
 * The PIN that authorises moving money. Every endpoint that sends, pays or withdraws checks it
 * here, so the rule is the same everywhere: no PIN set means no payment, not a free pass, and
 * a run of wrong guesses locks the PIN for a while whichever endpoint they came through.
 */
final class TransactionPin
{
    /** Wrong PINs allowed before the lock. */
    public const MAX_ATTEMPTS = 5;

    /** How long the lock lasts, in seconds. */
    public const LOCK_SECONDS = 15 * 60;

    /**
     * @throws ValidationException when the account has no PIN yet, is locked, or this one is wrong.
     */
    public static function verify(User $user, string $pin): void
    {
        $hashed = (string) ($user->transaction_pin ?? '');

        if ($hashed === '') {
            throw ValidationException::withMessages([
                'pin' => ['Set a transaction PIN before sending money.'],
            ]);
        }

        $key = self::key($user);
        if (RateLimiter::tooManyAttempts($key, self::MAX_ATTEMPTS)) {
            $minutes = (int) ceil(RateLimiter::availableIn($key) / 60);

            throw ValidationException::withMessages([
                'pin' => ["Too many wrong PINs. Try again in {$minutes} ".($minutes === 1 ? 'minute.' : 'minutes.')],
            ]);
        }

        if ($pin === '' || ! Hash::check($pin, $hashed)) {
            RateLimiter::hit($key, self::LOCK_SECONDS);
            $left = RateLimiter::remaining($key, self::MAX_ATTEMPTS);

            throw ValidationException::withMessages([
                'pin' => [$left > 0 && $left <= 2
                    ? "Invalid transaction PIN. {$left} ".($left === 1 ? 'try' : 'tries').' left before it locks.'
                    : 'Invalid transaction PIN.'],
            ]);
        }

        RateLimiter::clear($key);
    }

    /** A PIN that has just been reset through email starts with a clean slate. */
    public static function clearLock(User $user): void
    {
        RateLimiter::clear(self::key($user));
    }

    private static function key(User $user): string
    {
        return 'transaction-pin:'.$user->getKey();
    }
}
