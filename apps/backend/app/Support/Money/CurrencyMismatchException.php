<?php

namespace App\Support\Money;

use InvalidArgumentException;

class CurrencyMismatchException extends InvalidArgumentException
{
    public function __construct(string $expected, string $actual)
    {
        parent::__construct("Cannot combine {$actual} with {$expected}.");
    }
}
