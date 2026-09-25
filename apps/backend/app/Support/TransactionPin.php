<?php

namespace App\Support;

use App\Models\User;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * The PIN that authorises moving money. Every endpoint that sends, pays or withdraws checks it
 * here, so the rule is the same everywhere: no PIN set means no payment, not a free pass.
 */
final class TransactionPin
{
    /**
     * @throws ValidationException when the account has no PIN yet, or this one is wrong.
     */
    public static function verify(User $user, string $pin): void
    {
        $hashed = (string) ($user->transaction_pin ?? '');

        if ($hashed === '') {
            throw ValidationException::withMessages([
                'pin' => ['Set a transaction PIN before sending money.'],
            ]);
        }

        if ($pin === '' || ! Hash::check($pin, $hashed)) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction PIN.'],
            ]);
        }
    }
}
