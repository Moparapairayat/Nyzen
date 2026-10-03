<?php

namespace App\Filament\Widgets;

use App\Support\AdminAudit;
use Filament\Widgets\StatsOverviewWidget;
use Filament\Widgets\StatsOverviewWidget\Stat;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Throwable;

/** Read-only production checks for the team dashboard. */
class SystemHealthOverview extends StatsOverviewWidget
{
    protected static ?int $sort = 3;

    protected ?string $pollingInterval = '60s';

    public static function canView(): bool
    {
        return AdminAudit::may('dashboard');
    }

    protected function getStats(): array
    {
        return [
            $this->databaseStat(),
            $this->queueStat(),
            $this->storageStat(),
            $this->cacheStat(),
            $this->debugStat(),
        ];
    }

    private function databaseStat(): Stat
    {
        try {
            DB::select('select 1');

            return Stat::make('Database', 'Healthy')
                ->description('Connection is responding')
                ->color('success');
        } catch (Throwable $exception) {
            report($exception);

            return Stat::make('Database', 'Offline')
                ->description('Check the database connection')
                ->color('danger');
        }
    }

    private function queueStat(): Stat
    {
        try {
            $failed = Schema::hasTable('failed_jobs') ? DB::table('failed_jobs')->count() : 0;

            return Stat::make('Failed jobs', number_format($failed))
                ->description($failed === 0 ? 'Queue is clear' : 'Review failed queue jobs')
                ->color($failed === 0 ? 'success' : 'danger');
        } catch (Throwable $exception) {
            report($exception);

            return Stat::make('Failed jobs', 'Unknown')
                ->description('Could not read the queue')
                ->color('warning');
        }
    }

    private function storageStat(): Stat
    {
        $writable = is_writable(storage_path()) && is_writable(storage_path('framework/cache'));

        return Stat::make('Storage', $writable ? 'Writable' : 'Check it')
            ->description($writable ? 'Logs and cache can be written' : 'Storage permissions need attention')
            ->color($writable ? 'success' : 'danger');
    }

    private function cacheStat(): Stat
    {
        try {
            $key = 'admin:health-check:'.bin2hex(random_bytes(8));
            Cache::put($key, true, 10);
            $working = Cache::get($key) === true;
            Cache::forget($key);

            return Stat::make('Cache', $working ? 'Healthy' : 'Check it')
                ->description($working ? 'Read/write check passed' : 'Cache value could not be read')
                ->color($working ? 'success' : 'warning');
        } catch (Throwable $exception) {
            report($exception);

            return Stat::make('Cache', 'Unavailable')
                ->description('Check cache configuration')
                ->color('warning');
        }
    }

    private function debugStat(): Stat
    {
        $debug = (bool) config('app.debug');

        return Stat::make('Debug mode', $debug ? 'ON' : 'OFF')
            ->description($debug ? 'Disable before production' : 'Production-safe setting')
            ->color($debug ? 'danger' : 'success');
    }
}
