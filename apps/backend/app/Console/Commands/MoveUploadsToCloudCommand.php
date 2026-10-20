<?php

namespace App\Console\Commands;

use App\Models\SupportTicketAttachment;
use App\Models\User;
use App\Support\MediaStorage;
use Illuminate\Console\Command;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Support\Facades\Storage;
use Throwable;

/**
 * Moves uploads made before the R2 buckets were set up: profile photos to the media
 * disk, support attachments to the private one. Paths stay the same, so nothing in
 * the database changes. Safe to run again: files already moved are skipped.
 */
class MoveUploadsToCloudCommand extends Command
{
    protected $signature = 'media:move-to-cloud
        {--dry-run : List what would move without moving anything}
        {--keep : Leave the old copies on this server after copying}';

    protected $description = 'Move profile photos and support attachments from this server to the configured cloud disks';

    public function handle(): int
    {
        $source = Storage::disk('public');
        $dry = (bool) $this->option('dry-run');
        $keep = (bool) $this->option('keep');

        if (MediaStorage::mediaDisk() === 'public' && MediaStorage::privateDisk() === 'local') {
            $this->warn('MEDIA_DISK and PRIVATE_DISK still point at this server. Set them to r2-public and r2-private first.');

            return self::FAILURE;
        }

        $photos = User::query()
            ->whereNotNull('profile_photo_path')
            ->where('profile_photo_path', '!=', '')
            ->pluck('profile_photo_path')
            ->all();
        $attachments = SupportTicketAttachment::query()->pluck('storage_path')->filter()->all();

        $moved = 0;
        $failed = 0;
        foreach ([[$photos, MediaStorage::media(), 'public'], [$attachments, MediaStorage::private(), 'private']] as [$paths, $target, $visibility]) {
            foreach ($paths as $path) {
                $result = $this->moveOne($source, $target, (string) $path, $visibility, $dry, $keep);
                if ($result === true) {
                    $moved++;
                } elseif ($result === false) {
                    $failed++;
                }
            }
        }

        $this->info(($dry ? 'Would move ' : 'Moved ').$moved.' file(s).'.($failed ? " {$failed} failed, see above." : ''));

        return $failed ? self::FAILURE : self::SUCCESS;
    }

    /** True when moved (or would be), false when it failed, null when there was nothing to do. */
    private function moveOne(Filesystem $source, Filesystem $target, string $path, string $visibility, bool $dry, bool $keep): ?bool
    {
        if ($path === '' || ! $source->exists($path)) {
            return null;
        }
        if ($dry) {
            $this->line("  {$path}");

            return true;
        }

        try {
            if (! $target->exists($path)) {
                $stream = $source->readStream($path);
                $target->writeStream($path, $stream, ['visibility' => $visibility]);
                if (is_resource($stream)) {
                    fclose($stream);
                }
            }
            if (! $target->exists($path) || $target->size($path) !== $source->size($path)) {
                throw new \RuntimeException('the copy does not match the original');
            }
            if (! $keep) {
                $source->delete($path);
            }

            return true;
        } catch (Throwable $e) {
            $this->error("  {$path}: {$e->getMessage()}");

            return false;
        }
    }
}
