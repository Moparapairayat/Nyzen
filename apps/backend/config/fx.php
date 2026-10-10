<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Currency conversion
    |--------------------------------------------------------------------------
    |
    | The spread is NyZen's margin on a conversion, taken from the amount the
    | customer receives and booked to the FX revenue account. Quotes hold their
    | rate for a short window so the customer converts at the rate they saw.
    |
    */

    'spread_percent' => (string) env('FX_SPREAD_PERCENT', '0.50'),

    'quote_ttl_seconds' => (int) env('FX_QUOTE_TTL_SECONDS', 30),

    // Smallest amount that can be converted, in the source currency's major unit.
    'min_amounts' => [
        'USD' => (string) env('FX_MIN_AMOUNT_USD', '0.10'),
        'USDT' => (string) env('FX_MIN_AMOUNT_USDT', '0.10'),
        'GBP' => (string) env('FX_MIN_AMOUNT_GBP', '0.10'),
        'BDT' => (string) env('FX_MIN_AMOUNT_BDT', '10.00'),
    ],

    'min_amount' => (string) env('FX_MIN_AMOUNT', '0.10'),

    'manual_mode' => (bool) env('FX_MANUAL_MODE', false),

    'rates' => [
        'bdt' => (float) env('FX_RATE_BDT', 120.00),
    ],

];
