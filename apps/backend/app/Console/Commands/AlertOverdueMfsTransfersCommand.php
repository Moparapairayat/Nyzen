<?php

namespace App\Console\Commands;

use App\Services\MfsLifecycleService;
use Illuminate\Console\Command;

class AlertOverdueMfsTransfersCommand extends Command
{
    protected $signature = 'mfs:alert-overdue';

    protected $description = 'Email the operations inbox about wallet transfers that have waited too long to be sent.';

    public function handle(MfsLifecycleService $lifecycle): int
    {
        $count = $lifecycle->alertOverdue();
        $this->info($count > 0 ? "Reported {$count} waiting transfer(s)." : 'Nothing overdue.');

        return self::SUCCESS;
    }
}
