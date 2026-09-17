<?php

namespace App\Console\Commands;

use App\Services\BankAccountBillingService;
use Illuminate\Console\Command;
use Illuminate\Support\Carbon;

class ChargeBankAccountMonthlyFeesCommand extends Command
{
    protected $signature = 'bank-accounts:charge-monthly-fees
        {--date= : Charge fees due up to this YYYY-MM-DD date}
        {--limit=250 : Maximum accounts to evaluate per run}';

    protected $description = 'Automatically charge monthly bank account fees and enforce payment lifecycle rules.';

    public function handle(BankAccountBillingService $billingService): int
    {
        $dateOption = trim((string) $this->option('date'));
        $targetDate = $dateOption !== '' ? Carbon::parse($dateOption)->startOfDay() : now()->startOfDay();
        $limit = max((int) $this->option('limit'), 1);

        $stats = $billingService->processDueAccounts($targetDate, $limit);

        $this->info(sprintf(
            'Monthly bank fee run completed. processed=%d charged=%d failed=%d suspended=%d closed=%d skipped=%d',
            $stats['processed'],
            $stats['charged'],
            $stats['failed'],
            $stats['suspended'],
            $stats['closed'],
            $stats['skipped'],
        ));

        return self::SUCCESS;
    }
}
