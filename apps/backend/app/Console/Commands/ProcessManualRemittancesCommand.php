<?php

namespace App\Console\Commands;

use App\Services\RemittanceLifecycleService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

class ProcessManualRemittancesCommand extends Command
{
    protected $signature = 'remittances:process-manual
        {--at= : Process remittances due up to this ISO date/time}
        {--limit=250 : Maximum remittances to evaluate per run}';

    protected $description = 'Advance manual remittance requests through review, partner processing, and delivery states.';

    public function handle(RemittanceLifecycleService $lifecycle): int
    {
        $atOption = trim((string) $this->option('at'));
        $targetTime = $atOption !== '' ? Carbon::parse($atOption) : now();
        $limit = max((int) $this->option('limit'), 1);

        $stats = $lifecycle->processDueRemittances($targetTime, $limit);

        $this->info(sprintf(
            'Manual remittance run completed. processed=%d pending_review=%d processing=%d delivered=%d skipped=%d',
            $stats['processed'],
            $stats['pending_review'],
            $stats['processing'],
            $stats['delivered'],
            $stats['skipped'],
        ));

        return self::SUCCESS;
    }
}
