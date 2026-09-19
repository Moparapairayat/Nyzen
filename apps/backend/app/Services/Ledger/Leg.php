<?php

namespace App\Services\Ledger;

use App\Models\LedgerAccount;
use App\Models\Posting;
use App\Support\Money\Money;
use InvalidArgumentException;

/**
 * One side of a journal entry: an account, a direction and a positive amount.
 */
final class Leg
{
    private function __construct(
        public readonly LedgerAccount $account,
        public readonly string $direction,
        public readonly Money $amount,
    ) {
        if (! $amount->isPositive()) {
            throw new InvalidArgumentException('A ledger leg must move a positive amount.');
        }
    }

    public static function debit(LedgerAccount $account, Money $amount): self
    {
        return new self($account, Posting::DEBIT, $amount);
    }

    public static function credit(LedgerAccount $account, Money $amount): self
    {
        return new self($account, Posting::CREDIT, $amount);
    }
}
