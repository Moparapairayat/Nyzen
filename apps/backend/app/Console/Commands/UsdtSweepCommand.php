<?php

namespace App\Console\Commands;

use App\Services\UsdtSweepService;
use Illuminate\Console\Command;

/**
 * Moves NyZen's part of the customers' sub-accounts to the main ZiiroPay account, which pays for
 * cards, and finishes earlier moves once ZiiroPay's history shows them. Does nothing until it is
 * turned on and the main account's address is set.
 */
class UsdtSweepCommand extends Command
{
    protected $signature = 'usdt:sweep {--limit=500}';

    protected $description = 'Move NyZen\'s part of the USDT sub-accounts to the main ZiiroPay account.';

    public function handle(UsdtSweepService $sweeps): int
    {
        $finished = $sweeps->confirmSubmitted();
        if (! $sweeps->isReady()) {
            $this->info('Moving USDT to the main account is off, or its address is not set.');

            return self::SUCCESS;
        }
        $made = $sweeps->run(max(1, (int) $this->option('limit')));
        $this->info("Moved from {$made} sub-account".($made === 1 ? '' : 's').", finished {$finished} earlier move".($finished === 1 ? '' : 's').'.');

        return self::SUCCESS;
    }
}
