<?php

namespace App\Services\Ledger;

use App\Models\LedgerAccount;
use App\Support\Money\Money;
use RuntimeException;

class InsufficientFundsException extends RuntimeException
{
    public function __construct(
        public readonly LedgerAccount $account,
        public readonly Money $available,
        public readonly Money $required,
    ) {
        parent::__construct("Insufficient funds in {$account->code}.");
    }
}
