<?php

namespace App\Console\Commands;

use App\Services\UsdtSendService;
use Illuminate\Console\Command;

/**
 * USDT sends ZiiroPay accepted are finished once its history lists them, so a send never stays
 * "on its way" because a webhook was missed.
 */
class UsdtSendsCommand extends Command
{
    protected $signature = 'usdt:sends {--limit=200}';

    protected $description = 'Finish USDT sends ZiiroPay has completed, in case a webhook was missed.';

    public function handle(UsdtSendService $sends): int
    {
        $finished = $sends->confirmSubmitted(max(1, (int) $this->option('limit')));
        $this->info("Finished {$finished} USDT send".($finished === 1 ? '' : 's').'.');

        return self::SUCCESS;
    }
}
