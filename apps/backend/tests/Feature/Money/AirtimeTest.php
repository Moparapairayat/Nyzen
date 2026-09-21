<?php

use App\Http\Controllers\Api\ServiceModuleController;

/** Call the controller's private wallet-limit helper with a made-up operator. */
function operatorLimits(array $operator, string $walletCurrency, array $supported): array
{
    $controller = app(ServiceModuleController::class);
    $method = new ReflectionMethod($controller, 'operatorLimitsInWalletCurrency');
    $method->setAccessible(true);

    return $method->invoke($controller, $operator, $walletCurrency, $supported);
}

test('an operator priced in the wallet currency keeps its own limits', function () {
    [$min, $max] = operatorLimits([
        'sender_currency_code' => 'USD',
        'destination_currency_code' => 'BDT',
        'supports_local_amounts' => true,
        'min_amount' => 1.0,
        'max_amount' => 100.0,
        'local_min_amount' => 120.0,
        'local_max_amount' => 12000.0,
    ], 'USD', ['USD', 'BDT']);

    expect($min)->toBe(1.0)
        ->and($max)->toBe(100.0);
});

test('an operator billed in local money uses its local limits', function () {
    [$min, $max] = operatorLimits([
        'sender_currency_code' => 'USD',
        'destination_currency_code' => 'BDT',
        'supports_local_amounts' => true,
        'min_amount' => 1.0,
        'max_amount' => 100.0,
        'local_min_amount' => 120.0,
        'local_max_amount' => 12000.0,
    ], 'BDT', ['USD', 'BDT']);

    expect($min)->toBe(120.0)
        ->and($max)->toBe(12000.0);
});

test('limits in another currency are converted into wallet money', function () {
    [$min, $max] = operatorLimits([
        'sender_currency_code' => 'USD',
        'destination_currency_code' => 'NGN',
        'supports_local_amounts' => false,
        'min_amount' => 1.0,
        'max_amount' => 100.0,
    ], 'EUR', ['USD', 'EUR']);

    expect($min)->toBeFloat()->toBeGreaterThan(0)
        ->and($max)->toBeFloat()->toBeGreaterThan($min);
});

test('an operator we cannot price in wallet money reports no limits', function () {
    [$min, $max] = operatorLimits([
        'sender_currency_code' => 'NGN',
        'destination_currency_code' => 'NGN',
        'supports_local_amounts' => false,
        'min_amount' => 500.0,
        'max_amount' => 50000.0,
    ], 'USD', ['USD', 'EUR']);

    expect($min)->toBeNull()
        ->and($max)->toBeNull();
});
