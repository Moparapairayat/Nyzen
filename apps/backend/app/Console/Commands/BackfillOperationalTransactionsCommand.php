<?php

namespace App\Console\Commands;

use App\Models\Transaction;
use App\Services\TransactionDomainSyncService;
use Illuminate\Console\Command;

class BackfillOperationalTransactionsCommand extends Command
{
    protected $signature = 'transactions:backfill-operational {--chunk=200 : Chunk size for transaction processing}';

    protected $description = 'Backfill normalized operational tables from existing transaction rows.';

    public function handle(TransactionDomainSyncService $sync): int
    {
        $chunkSize = max(50, (int) $this->option('chunk'));
        $types = [
            'loan',
            'loan_repayment',
            'mfs',
            'bill_pay',
            'gift_card',
            'airtime',
            'education_fee',
            'microfinance',
            'donation',
        ];

        $counts = array_fill_keys($types, 0);
        $total = 0;

        Transaction::query()
            ->whereIn('type', $types)
            ->orderBy('id')
            ->chunkById($chunkSize, function ($transactions) use ($sync, &$counts, &$total): void {
                foreach ($transactions as $transaction) {
                    $sync->sync($transaction);
                    $type = strtolower(trim((string) $transaction->type));
                    $counts[$type] = ($counts[$type] ?? 0) + 1;
                    $total++;
                }
            });

        $this->info("Backfilled {$total} transaction rows into normalized operational tables.");
        foreach ($counts as $type => $count) {
            $this->line(sprintf(' - %s: %d', $type, $count));
        }

        return self::SUCCESS;
    }
}
