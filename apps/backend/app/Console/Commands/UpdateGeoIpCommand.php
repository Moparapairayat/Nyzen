<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Http;
use PharData;
use Throwable;

class UpdateGeoIpCommand extends Command
{
    protected $signature = 'geoip:update';

    protected $description = 'Download the latest free GeoLite2 country file from MaxMind.';

    public function handle(): int
    {
        $settings = \App\Models\ProviderSetting::resolve();
        $key = trim((string) ($settings?->maxmind_license_key ?: config('services.geoip.license_key', '')));
        if ($key === '') {
            $this->warn('MAXMIND_LICENSE_KEY is not set. Countries will not be guessed from internet addresses.');

            return self::SUCCESS;
        }

        $target = (string) config('services.geoip.database');
        $work = storage_path('app/geoip/download-'.uniqid());
        File::ensureDirectoryExists($work);

        try {
            $archive = $work.'/country.tar.gz';
            Http::timeout(120)
                ->sink($archive)
                ->get('https://download.maxmind.com/app/geoip_download', [
                    'edition_id' => 'GeoLite2-Country',
                    'license_key' => $key,
                    'suffix' => 'tar.gz',
                ])
                ->throw();

            (new PharData($archive))->extractTo($work, null, true);
            $found = collect(File::allFiles($work))->first(fn ($file) => $file->getFilename() === 'GeoLite2-Country.mmdb');
            if ($found === null) {
                $this->error('The download did not contain GeoLite2-Country.mmdb.');

                return self::FAILURE;
            }

            File::ensureDirectoryExists(dirname($target));
            // Swapped in whole, so a request never reads a half-written file.
            File::copy($found->getPathname(), $target.'.new');
            File::move($target.'.new', $target);
        } catch (Throwable $e) {
            $this->error('GeoIP update failed: '.$e->getMessage());

            return self::FAILURE;
        } finally {
            File::deleteDirectory($work);
        }

        $this->info('GeoIP country file updated.');

        return self::SUCCESS;
    }
}
