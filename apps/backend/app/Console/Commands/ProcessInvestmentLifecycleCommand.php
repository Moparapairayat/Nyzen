<?php

namespace App\Console\Commands;

use App\Services\InvestmentService;
use Illuminate\Console\Command;

class ProcessInvestmentLifecycleCommand extends Command
{
    protected $signature = 'investments:process-lifecycle {--limit=250 : Maximum due positions to process}';

    protected $description = 'Process scheduled profit payouts and maturities for NyZen investment positions';

    public function handle(InvestmentService $investments): int
    {
        $summary = $investments->processDuePositions((int) $this->option('limit'));

        $this->info(sprintf(
            'Processed %d positions | payouts: %d | maturities: %d',
            (int) ($summary['processed'] ?? 0),
            (int) ($summary['payouts'] ?? 0),
            (int) ($summary['maturities'] ?? 0),
        ));

        return self::SUCCESS;
    }
}
