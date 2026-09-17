<?php

namespace App\Console\Commands;

use App\Services\OperationalReconciliationService;
use Illuminate\Console\Command;

class ReconcileOperationalRecordsCommand extends Command
{
    protected $signature = 'transactions:reconcile-operational
        {--limit=500 : Max rows per table}';

    protected $description = 'Reconcile operational financial records against the ledger transactions.';

    public function handle(OperationalReconciliationService $reconciliation): int
    {
        $limit = max((int) $this->option('limit'), 1);
        $stats = $reconciliation->reconcile($limit);

        $this->info(sprintf(
            'Operational reconciliation completed. checked=%d opened=%d updated=%d resolved=%d',
            $stats['checked'],
            $stats['issues_opened'],
            $stats['issues_updated'],
            $stats['issues_resolved'],
        ));

        return self::SUCCESS;
    }
}
