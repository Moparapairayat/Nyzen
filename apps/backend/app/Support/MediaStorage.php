<?php

namespace App\Support;

use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * The one place uploads are stored and linked to.
 *
 * Media (profile photos) is public: anyone with the link may load it. Private files
 * (support attachments) are only ever handed out as a link that stops working after a
 * few minutes. Which disks these are is set in config/filesystems.php: this machine's
 * own folders by default, the Cloudflare R2 buckets on the server.
 */
class MediaStorage
{
    public static function media(): Filesystem
    {
        return Storage::disk(self::mediaDisk());
    }

    public static function private(): Filesystem
    {
        return Storage::disk(self::privateDisk());
    }

    public static function mediaDisk(): string
    {
        return (string) config('filesystems.media_disk', 'public');
    }

    public static function privateDisk(): string
    {
        return (string) config('filesystems.private_disk', 'local');
    }

    /** Absolute link to a public file, so the app can load it directly. */
    public static function url(?string $path): ?string
    {
        $path = trim((string) $path);
        if ($path === '') {
            return null;
        }

        return self::absolute(self::media()->url($path));
    }

    /**
     * A link to a private file that expires. Files uploaded before the private disk
     * existed are still on the public one, so those keep their old link.
     */
    public static function temporaryUrl(?string $path, ?int $minutes = null): ?string
    {
        $path = trim((string) $path);
        if ($path === '') {
            return null;
        }

        $minutes ??= max(1, (int) config('filesystems.private_link_minutes', 10));
        $disk = self::private();

        try {
            if (! $disk->exists($path) && Storage::disk('public')->exists($path)) {
                return self::absolute(Storage::disk('public')->url($path));
            }

            return self::absolute($disk->temporaryUrl($path, now()->addMinutes($minutes)));
        } catch (Throwable $e) {
            report($e);

            return null;
        }
    }

    /** Removes a public file, quietly: a missing file is already gone. */
    public static function deleteMedia(?string $path): void
    {
        $path = trim((string) $path);
        if ($path === '') {
            return;
        }

        try {
            self::media()->delete($path);
        } catch (Throwable $e) {
            report($e);
        }
    }

    private static function absolute(string $url): string
    {
        return str_starts_with($url, 'http://') || str_starts_with($url, 'https://') ? $url : url($url);
    }
}
