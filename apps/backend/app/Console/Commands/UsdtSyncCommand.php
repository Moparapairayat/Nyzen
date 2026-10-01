<?php

namespace App\Console\Commands;

use App\Models\UsdtDepositAddress;
use App\Services\UsdtDepositService;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Builder;

/**
 * Looks for USDT deposits without waiting for Strowallet's webhook, so a deposit is credited even
 * when the webhook never arrives. How often depends on how likely money is:
 *   recent: the address was on screen in the last two hours (the customer is probably sending);
 *   active: a deposit arrived in the last 30 days, or the address is new;
 *   all:    every address, once a day, as the last net.
 */
class UsdtSyncCommand extends Command
{
    protected $signature = 'usdt:sync {tier=recent : recent | active | all} {--limit=500}';

    protected $description = 'Look for USDT deposits on customers\' addresses, in case a webhook was missed.';

    public function handle(UsdtDepositService $deposits): int
    {
        $tier = (string) $this->argument('tier');
        $limit = max(1, (int) $this->option('limit'));

        $query = UsdtDepositAddress::query();
        match ($tier) {
            'recent' => $query
                ->where('last_viewed_at', '>=', now()->subHours(2))
                ->where(fn (Builder $q) => $q->whereNull('last_checked_at')->orWhere('last_checked_at', '<', now()->subMinute())),
            'active' => $query
                ->where(fn (Builder $q) => $q
                    ->whereHas('deposits', fn (Builder $d) => $d->where('created_at', '>=', now()->subDays(30)))
                    ->orWhere('created_at', '>=', now()->subDays(30)))
                ->where(fn (Builder $q) => $q->whereNull('last_checked_at')->orWhere('last_checked_at', '<', now()->subMinutes(50))),
            'all' => $query
                ->where(fn (Builder $q) => $q->whereNull('last_checked_at')->orWhere('last_checked_at', '<', now()->subHours(20))),
            default => null,
        };
        if (! in_array($tier, ['recent', 'active', 'all'], true)) {
            $this->error('Tier must be recent, active or all.');

            return self::FAILURE;
        }

        $checked = 0;
        $found = 0;
        $query->orderBy('last_checked_at')->limit($limit)->get()->each(function (UsdtDepositAddress $address) use ($deposits, &$checked, &$found): void {
            try {
                $found += count($deposits->sync($address));
            } catch (\Throwable $e) {
                // One address failing doesn't stop the rest; it is tried again next run.
                report($e);
            }
            $checked++;
        });

        $this->info("Checked {$checked} USDT address".($checked === 1 ? '' : 'es').", settled {$found} deposit".($found === 1 ? '' : 's').'.');

        return self::SUCCESS;
    }
}
