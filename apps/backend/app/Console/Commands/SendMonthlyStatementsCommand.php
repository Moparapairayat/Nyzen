<?php

namespace App\Console\Commands;

use App\Services\StatementService;
use Illuminate\Console\Command;

class SendMonthlyStatementsCommand extends Command
{
    protected $signature = 'statements:send-monthly {--limit=500 : Maximum users to process in a single run}';

    protected $description = 'Send monthly statement emails to users who enabled auto-send.';

    public function handle(StatementService $statementService): int
    {
        $limit = max((int) $this->option('limit'), 1);
        $stats = $statementService->sendScheduledMonthlyStatements($limit);

        $this->info(sprintf(
            'Monthly statements run completed. processed=%d sent=%d skipped=%d failed=%d',
            $stats['processed'] ?? 0,
            $stats['sent'] ?? 0,
            $stats['skipped'] ?? 0,
            $stats['failed'] ?? 0,
        ));

        return self::SUCCESS;
    }
}
