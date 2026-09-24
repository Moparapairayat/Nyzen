<?php

namespace App\Console\Commands;

use App\Services\StatementService;
use Illuminate\Console\Command;

class SendMonthlyStatementsCommand extends Command
{
    protected $signature = 'statements:send-monthly {--limit=500 : Maximum users to process in a single run}';

    protected $description = 'Email monthly statements to users who enabled auto-send, and tell active users their statement is ready.';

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

        $ready = $statementService->notifyStatementsReady();
        $this->info(sprintf(
            'Statement-ready notices: processed=%d notified=%d skipped=%d',
            $ready['processed'],
            $ready['notified'],
            $ready['skipped'],
        ));

        return self::SUCCESS;
    }
}
