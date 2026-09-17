<?php

namespace App\Console\Commands;

use App\Services\SavingsService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

class ProcessSavingsLifecycleCommand extends Command
{
    protected $signature = 'savings:process-lifecycle
        {--date= : Process savings plans due up to this ISO date/time}
        {--limit=250 : Maximum savings plans to evaluate per run}';

    protected $description = 'Advance NyZen savings plans through due, paused, and matured lifecycle states.';

    public function handle(SavingsService $savings): int
    {
        $dateOption = trim((string) $this->option('date'));
        $targetDate = $dateOption !== '' ? Carbon::parse($dateOption) : now();
        $limit = max((int) $this->option('limit'), 1);

        $stats = $savings->processDuePlans($targetDate, $limit);

        $this->info(sprintf(
            'Savings lifecycle run completed. processed=%d paid=%d due=%d paused=%d matured=%d skipped=%d',
            $stats['processed'],
            $stats['paid'],
            $stats['due'],
            $stats['paused'],
            $stats['matured'],
            $stats['skipped'],
        ));

        return self::SUCCESS;
    }
}
