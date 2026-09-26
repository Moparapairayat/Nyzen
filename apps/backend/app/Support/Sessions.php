<?php

namespace App\Support;

use App\Models\TrustedDevice;
use App\Models\User;

/**
 * The devices a person is signed in on. A refresh token is only good while the access token it
 * was issued with still exists, so revoking tokens here ends those sessions completely.
 */
final class Sessions
{
    /** Signs the person out everywhere, except the session given (the one making the change). */
    public static function revokeAll(User $user, ?int $keepTokenId = null): void
    {
        $user->tokens()
            ->when($keepTokenId !== null, fn ($query) => $query->whereKeyNot($keepTokenId))
            ->delete();

        TrustedDevice::query()->where('user_id', $user->id)->active()->update(['revoked_at' => now()]);
        $user->forceFill(['biometric_enabled' => false])->save();
    }

    public static function currentTokenId(User $user): ?int
    {
        // Null when signed in some other way than a token (a test, a first-party session).
        $id = $user->currentAccessToken()?->getKey(); // @phpstan-ignore nullsafe.neverNull

        return $id === null ? null : (int) $id;
    }
}
