<?php

namespace App\Support;

/**
 * Money that isn't backed by a payment (the "fund my wallet" shortcut, confirming a top-up with no
 * gateway behind it) is for trying the app on a developer's machine. It needs both a local or
 * testing environment and ALLOW_DEV_MONEY=true, so a server left on APP_ENV=local, or a local one
 * opened to the internet through a tunnel, doesn't hand out free money.
 */
class DevMoney
{
    public static function allowed(): bool
    {
        return app()->environment(['local', 'testing']) && (bool) config('app.allow_dev_money', false);
    }
}
