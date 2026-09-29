<?php

namespace App\Support;

use App\Models\User;

/**
 * Finds the NyZen account someone means to pay: by wallet ID, email, @username or phone number.
 */
class WalletRecipient
{
    public static function find(string $identifier): ?User
    {
        $value = trim($identifier);
        if ($value === '') {
            return null;
        }

        $email = strtolower($value);
        $username = strtolower(ltrim($value, '@'));
        $plainPhone = ltrim($value, '+');
        $walletId = strtoupper($value);

        return User::query()
            ->where(function ($builder) use ($email, $username, $value, $plainPhone, $walletId): void {
                $builder->where('wallet_id', $walletId)
                    ->orWhere('email', $email)
                    ->orWhereRaw('LOWER(username) = ?', [$username])
                    ->orWhere('phone', $value)
                    ->orWhereRaw("REPLACE(phone, '+', '') = ?", [$plainPhone]);
            })
            ->first();
    }
}
