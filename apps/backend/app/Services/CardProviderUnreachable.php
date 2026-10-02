<?php

namespace App\Services;

use RuntimeException;
use Throwable;

/**
 * The card partner didn't answer in time, or couldn't be reached. Unlike a refusal, this proves
 * nothing: the request may or may not have been carried out, so money is neither given back nor
 * counted as moved until the card partner's own records say which.
 */
class CardProviderUnreachable extends RuntimeException
{
    public function __construct(public readonly string $operation, ?Throwable $previous = null)
    {
        parent::__construct('We couldn’t reach our card partner just now. Try again in a moment.', 0, $previous);
    }
}
