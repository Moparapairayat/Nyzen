<?php

namespace App\Support\Money;

/**
 * How a result that falls between two minor units is resolved.
 *
 * Fees and FX use explicit modes so the rounding direction is a decision in
 * the calling code, never an accident of float arithmetic.
 */
enum RoundingMode: string
{
    /** 0.5 and above goes up; the usual commercial rounding. */
    case HalfUp = 'half_up';

    /** Towards zero. Used when the customer must never receive more than quoted. */
    case Down = 'down';

    /** Away from zero. Used when a fee must never be undercharged. */
    case Up = 'up';
}
