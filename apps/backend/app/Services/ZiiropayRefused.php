<?php

namespace App\Services;

use RuntimeException;

/** ZiiroPay answered and said no: nothing was done. */
class ZiiropayRefused extends RuntimeException
{
    public function __construct(string $message, public readonly string $providerMessage = '')
    {
        parent::__construct($message);
    }
}
