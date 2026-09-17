<?php

namespace App\Console\Commands;

use App\Services\LoanBillingService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

class ChargeLoanInstallmentsCommand extends Command
{
    protected $signature = 'loans:process-installments
        {--date= : Process installments due up to this YYYY-MM-DD date}
        {--limit=250 : Maximum loans to evaluate per run}';

    protected $description = 'Automatically collect due loan installments and enforce overdue/paid/closed lifecycle rules.';

    public function handle(LoanBillingService $billingService): int
    {
        $dateOption = trim((string) $this->option('date'));
        $targetDate = $dateOption !== '' ? Carbon::parse($dateOption)->startOfDay() : now()->startOfDay();
        $limit = max((int) $this->option('limit'), 1);

        $stats = $billingService->processDueLoans($targetDate, $limit);

        $this->info(sprintf(
            'Loan billing run completed. processed=%d charged=%d overdue=%d paid=%d closed=%d skipped=%d',
            $stats['processed'],
            $stats['charged'],
            $stats['overdue'],
            $stats['paid'],
            $stats['closed'],
            $stats['skipped'],
        ));

        return self::SUCCESS;
    }
}
