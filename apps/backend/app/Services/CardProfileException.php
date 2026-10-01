<?php

namespace App\Services;

use RuntimeException;

/**
 * Why a card can't be ordered yet, in a way the app can act on: the card profile questions are
 * unanswered, or the card partner is still checking (or has turned down) the customer's identity.
 */
class CardProfileException extends RuntimeException
{
    public const PROFILE_REQUIRED = 'CARD_PROFILE_REQUIRED';

    public const KYC_PENDING = 'CARD_KYC_PENDING';

    public const KYC_REJECTED = 'CARD_KYC_REJECTED';

    public function __construct(public readonly string $reasonCode, string $message)
    {
        parent::__construct($message);
    }
}
