<?php

use App\Support\Money\CurrencyMismatchException;
use App\Support\Money\Money;
use App\Support\Money\RoundingMode;

test('parses decimal strings into exact minor units', function () {
    expect(Money::of('12.50', 'usd')->minor())->toBe(1250)
        ->and(Money::of('0.01', 'USD')->minor())->toBe(1)
        ->and(Money::of('-3.20', 'USD')->minor())->toBe(-320)
        ->and(Money::of('12.500', 'USD')->minor())->toBe(1250)
        ->and(Money::of(7, 'USD')->minor())->toBe(700);
});

test('respects each currency exponent', function () {
    expect(Money::of('1250', 'JPY')->minor())->toBe(1250)
        ->and(Money::of('1.250', 'KWD')->minor())->toBe(1250)
        ->and(Money::ofMinor(1250, 'JPY')->toDecimal())->toBe('1250')
        ->and(Money::ofMinor(1250, 'KWD')->toDecimal())->toBe('1.250')
        ->and(Money::ofMinor(5, 'USD')->toDecimal())->toBe('0.05')
        ->and(Money::ofMinor(-5, 'USD')->toDecimal())->toBe('-0.05');
});

test('rejects precision the currency does not have', function () {
    Money::of('1.234', 'USD');
})->throws(InvalidArgumentException::class);

test('rejects malformed amounts and unknown currencies', function (string $amount, string $currency) {
    Money::of($amount, $currency);
})->throws(InvalidArgumentException::class)->with([
    ['1e3', 'USD'],
    ['12,50', 'USD'],
    ['', 'USD'],
    ['10', 'XYZ'],
]);

test('adds and subtracts without drift', function () {
    $total = Money::zero('USD');
    for ($i = 0; $i < 10; $i++) {
        $total = $total->plus(Money::of('0.10', 'USD'));
    }

    expect($total->equals(Money::of('1.00', 'USD')))->toBeTrue()
        ->and($total->minus(Money::of('1.00', 'USD'))->isZero())->toBeTrue();
});

test('refuses to combine different currencies', function () {
    Money::of('1', 'USD')->plus(Money::of('1', 'EUR'));
})->throws(CurrencyMismatchException::class);

test('converts across currencies with different exponents', function () {
    expect(Money::of('12.50', 'USD')->convert('BDT', '121.6', RoundingMode::HalfUp)->toDecimal())->toBe('1520.00')
        ->and(Money::of('10.00', 'USD')->convert('JPY', '149.335', RoundingMode::Down)->toDecimal())->toBe('1493')
        ->and(Money::of('1000', 'JPY')->convert('USD', '0.0066964', RoundingMode::HalfUp)->toDecimal())->toBe('6.70');
});

test('rounds in the requested direction', function () {
    $amount = Money::of('10.00', 'USD');

    expect($amount->convert('EUR', '0.92345', RoundingMode::Down)->toDecimal())->toBe('9.23')
        ->and($amount->convert('EUR', '0.92345', RoundingMode::Up)->toDecimal())->toBe('9.24')
        ->and($amount->convert('EUR', '0.92345', RoundingMode::HalfUp)->toDecimal())->toBe('9.23')
        ->and($amount->convert('EUR', '0.9235', RoundingMode::HalfUp)->toDecimal())->toBe('9.24');
});

test('takes percentages with an explicit rounding direction', function () {
    $amount = Money::of('33.33', 'USD');

    expect($amount->percentage('1.5', RoundingMode::Up)->toDecimal())->toBe('0.50')
        ->and($amount->percentage('1.5', RoundingMode::Down)->toDecimal())->toBe('0.49');
});

test('serializes as a decimal string, never a float', function () {
    expect(json_encode(Money::of('0.10', 'USD')))->toBe('{"amount":"0.10","minor":10,"currency":"USD"}');
});
