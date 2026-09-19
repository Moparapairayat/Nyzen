<?php

namespace App\Support;

use Illuminate\Support\Facades\Storage;

/**
 * Absolute URL for a file on the public disk (profile photos and the like),
 * so the mobile app can load it directly.
 */
class PublicAsset
{
    public static function url(?string $path): ?string
    {
        $cleanPath = trim((string) $path);
        if ($cleanPath === '') {
            return null;
        }

        $relativeUrl = Storage::disk('public')->url($cleanPath);
        if (str_starts_with($relativeUrl, 'http://') || str_starts_with($relativeUrl, 'https://')) {
            return $relativeUrl;
        }

        return url($relativeUrl);
    }
}
