<?php

use App\Http\Controllers\Api\VirtualCardController;
use App\Models\VirtualCardTransaction;

/** Call one of the controller's private helpers. */
function cardHelper(string $name, mixed ...$args): mixed
{
    $controller = app(VirtualCardController::class);
    $method = new ReflectionMethod($controller, $name);
    $method->setAccessible(true);

    return $method->invoke($controller, ...$args);
}

test('a declined provider row keeps the reason the provider gave', function () {
    expect(cardHelper('declineReasonFrom', ['status' => 'declined', 'narrative' => 'Insufficient funds'], 'declined'))
        ->toBe('Insufficient funds')
        ->and(cardHelper('declineReasonFrom', ['reason' => 'Card frozen'], 'failed'))->toBe('Card frozen');
});

test('a successful row has no decline reason', function () {
    expect(cardHelper('declineReasonFrom', ['narrative' => 'Netflix'], 'completed'))->toBeNull();
});

test('rows synced before reasons were kept still show one from the provider row', function () {
    $row = new VirtualCardTransaction([
        'status' => 'declined',
        'meta' => ['provider_row' => ['response_message' => 'Insufficient balance']],
    ]);
    $stored = new VirtualCardTransaction([
        'status' => 'declined',
        'meta' => ['decline_reason' => 'Over the card limit'],
    ]);

    expect(cardHelper('storedDeclineReason', $row))->toBe('Insufficient balance')
        ->and(cardHelper('storedDeclineReason', $stored))->toBe('Over the card limit');
});
