<?php

namespace App\Console\Commands;

use App\Services\MicrofinanceLifecycleService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

class ProcessManualMicrofinancePaymentsCommand extends Command
{
    protected $signature = 'microfinance:process-manual
        {--at= : Process microfinance payments due up to this ISO date/time}
        {--limit=250 : Maximum microfinance payments to evaluate per run}';

    protected $description = 'Advance manual microfinance payment requests through review, branch processing, and completion states.';

    public function handle(MicrofinanceLifecycleService $lifecycle): int
    {
        $atOption = trim((string) $this->option('at'));
        $targetTime = $atOption !== '' ? Carbon::parse($atOption) : now();
        $limit = max((int) $this->option('limit'), 1);

        $stats = $lifecycle->processDuePayments($targetTime, $limit);

        $this->info(sprintf(
            'Manual microfinance run completed. processed=%d pending_review=%d processing=%d completed=%d skipped=%d',
            $stats['processed'],
            $stats['pending_review'],
            $stats['processing'],
            $stats['completed'],
            $stats['skipped'],
        ));

        return self::SUCCESS;
    }
}
