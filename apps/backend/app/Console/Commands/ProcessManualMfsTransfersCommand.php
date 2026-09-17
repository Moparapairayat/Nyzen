<?php

namespace App\Console\Commands;

use App\Services\MfsLifecycleService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

class ProcessManualMfsTransfersCommand extends Command
{
    protected $signature = 'mfs:process-manual
        {--at= : Process MFS transfers due up to this ISO date/time}
        {--limit=250 : Maximum MFS transfers to evaluate per run}';

    protected $description = 'Advance manual MFS transfer requests through validation, wallet processing, and completion states.';

    public function handle(MfsLifecycleService $lifecycle): int
    {
        $atOption = trim((string) $this->option('at'));
        $targetTime = $atOption !== '' ? Carbon::parse($atOption) : now();
        $limit = max((int) $this->option('limit'), 1);

        $stats = $lifecycle->processDueTransfers($targetTime, $limit);

        $this->info(sprintf(
            'Manual MFS run completed. processed=%d pending_review=%d processing=%d completed=%d failed=%d skipped=%d',
            $stats['processed'],
            $stats['pending_review'],
            $stats['processing'],
            $stats['completed'],
            $stats['failed'],
            $stats['skipped'],
        ));

        return self::SUCCESS;
    }
}
