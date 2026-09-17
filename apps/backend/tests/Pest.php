<?php

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/*
|--------------------------------------------------------------------------
| Test Case
|--------------------------------------------------------------------------
*/

pest()->extend(TestCase::class)->in('Feature');
pest()->extend(TestCase::class)->use(RefreshDatabase::class)->in('Feature/Money');

/*
|--------------------------------------------------------------------------
| Expectations
|--------------------------------------------------------------------------
*/

/**
 * Money comparisons must be exact. Comparing balances with == on floats is how
 * rounding drift hides in a wallet, so tests assert on string-formatted values.
 */
expect()->extend('toEqualMoney', function (float|int|string $expected, int $decimals = 2) {
    $format = fn ($value) => number_format((float) $value, $decimals, '.', '');

    expect($format($this->value))->toBe($format($expected));

    return $this;
});
