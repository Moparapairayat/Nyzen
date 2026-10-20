<?php

namespace App\Support;

/**
 * Absolute URL for a public upload (profile photos and the like),
 * so the mobile app can load it directly.
 */
class PublicAsset
{
    public static function url(?string $path): ?string
    {
        return MediaStorage::url($path);
    }
}
