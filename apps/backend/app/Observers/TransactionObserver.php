<?php

namespace App\Observers;

use App\Models\Transaction;
use App\Services\TransactionDomainSyncService;

class TransactionObserver
{
    public function saved(Transaction $transaction): void
    {
        app(TransactionDomainSyncService::class)->sync($transaction);
    }
}
