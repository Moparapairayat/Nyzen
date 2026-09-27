<?php

namespace App\Support;

use App\Models\User;
use App\Services\ResendMailService;
use Throwable;

/**
 * After someone changes their password while signed in: every other phone is signed out, and the
 * account's email hears about it, so a change they didn't make doesn't go unnoticed.
 */
class PasswordChanged
{
    public static function handle(User $user): void
    {
        Sessions::revokeAll($user, Sessions::currentTokenId($user));

        try {
            app(ResendMailService::class)->sendSecurityNotice(
                (string) $user->email,
                'Your NyZen password was changed',
                'Your password was changed from the NyZen app, and every other phone was signed out. '
                .'If this wasn’t you, reset your password now from the log-in screen and write to '
                .config('mail.from.address', 'support@nyzen.one').'.',
            );
        } catch (Throwable) {
            // The change stands even if the email can't go out right now.
        }
    }
}
