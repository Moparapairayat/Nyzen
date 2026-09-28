<?php

use App\Models\KycSubmission;

/*
 * The number the app reads for identity verification. Opening the check and leaving before
 * sending it is not "in review": nothing was sent.
 */

test('opening the check without sending it is its own state, not in review', function (string $status) {
    expect(KycSubmission::appFlag($status))->toBe(4);
})->with(['session_created', 'created', 'started', 'In Progress', 'in-progress']);

test('only a sent check is in review', function (string $status) {
    expect(KycSubmission::appFlag($status))->toBe(2);
})->with(['in_review', 'In Review', 'submitted', 'escalated', 'pending']);

test('approved, rejected, and lapsed or not started', function () {
    expect(KycSubmission::appFlag('approved'))->toBe(1)
        ->and(KycSubmission::appFlag('declined'))->toBe(3)
        ->and(KycSubmission::appFlag('expired'))->toBe(0)
        ->and(KycSubmission::appFlag('not_started'))->toBe(0)
        ->and(KycSubmission::appFlag(null))->toBe(0);
});
