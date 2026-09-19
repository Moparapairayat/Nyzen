<?php

namespace App\Contracts;

interface FxRateProvider
{
    /**
     * The mid-market rate: units of `$to` for one unit of `$from`, as a
     * decimal string (never a float, so it can be stored and replayed exactly).
     */
    public function midRate(string $from, string $to): string;
}
