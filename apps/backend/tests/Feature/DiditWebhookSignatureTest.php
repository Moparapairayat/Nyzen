<?php

use App\Services\DiditService;
use Illuminate\Foundation\Testing\RefreshDatabase;

uses(RefreshDatabase::class);

/*
 * Didit's webhooks are trusted only with a valid X-Signature-V2 over the body as sent: keys sorted
 * at every level, whole floats as integers, empty objects kept as objects.
 */

beforeEach(function () {
    config(['services.didit.webhook_secret' => 'didit-test-secret']);
});

/** Didit's own canonical form, written independently: sort keys everywhere, 1.0 -> 1. */
function diditCanonical(mixed $value): mixed
{
    if (is_array($value)) {
        return array_map('diditCanonical', $value);
    }
    if (is_object($value)) {
        $fields = get_object_vars($value);
        ksort($fields, SORT_STRING);
        $out = new stdClass;
        foreach ($fields as $key => $item) {
            $out->{$key} = diditCanonical($item);
        }

        return $out;
    }
    if (is_float($value) && floor($value) === $value) {
        return (int) $value;
    }

    return $value;
}

function diditSign(string $raw, string $secret = 'didit-test-secret'): string
{
    return hash_hmac('sha256', json_encode(diditCanonical(json_decode($raw, false)), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE), $secret);
}

test('a body with empty objects, floats and unicode verifies', function () {
    $raw = '{"status":"Approved","session_id":"s-1","metadata":{},"decision":{"face_matches":[{"score":98.0,"warnings":[]}],"note":"Dhaka — ঢাকা"},"webhook_type":"status.updated"}';

    expect(app(DiditService::class)->verifyWebhookSignature($raw, (string) time(), diditSign($raw)))->toBeTrue();
});

test('a changed decision, an old timestamp or another secret fails', function () {
    $raw = '{"status":"Declined","session_id":"s-1","decision":{}}';
    $service = app(DiditService::class);

    expect($service->verifyWebhookSignature(str_replace('Declined', 'Approved', $raw), (string) time(), diditSign($raw)))->toBeFalse()
        ->and($service->verifyWebhookSignature($raw, (string) (time() - 301), diditSign($raw)))->toBeFalse()
        ->and($service->verifyWebhookSignature($raw, (string) time(), diditSign($raw, 'not-ours')))->toBeFalse()
        ->and($service->verifyWebhookSignature($raw, (string) time(), null))->toBeFalse();
});

test('the simple signature alone is not accepted', function () {
    $this->withHeaders([
        'X-Timestamp' => (string) time(),
        'X-Signature-Simple' => hash_hmac('sha256', time().':s-1:Approved:status.updated', 'didit-test-secret'),
    ])->postJson('/api/v1/kyc/didit/webhook', ['session_id' => 's-1', 'status' => 'Approved', 'webhook_type' => 'status.updated'])
        ->assertUnauthorized();
});

test('with no secret set, no webhook is taken at its word', function () {
    config(['services.didit.webhook_secret' => '']);

    $this->postJson('/api/v1/kyc/didit/webhook', ['session_id' => 's-1', 'status' => 'Approved'])->assertStatus(503);
});

test('every attempt carries the same vendor_data, so Didit sees one person', function () {
    $method = new ReflectionMethod(DiditService::class, 'buildVendorData');
    $user = App\Models\User::factory()->create();

    expect($method->invoke(app(DiditService::class), $user))->toBe('nyzen_user_'.$user->id)
        ->and($method->invoke(app(DiditService::class), $user))->toBe('nyzen_user_'.$user->id);
});

test('the v3 statuses land where they belong', function () {
    expect(App\Support\KycStatusStateMachine::normalize('In Progress'))->toBe('session_created')
        ->and(App\Support\KycStatusStateMachine::normalize('Resubmitted'))->toBe('session_created')
        ->and(App\Support\KycStatusStateMachine::normalize('Kyc Expired'))->toBe('expired')
        ->and(App\Support\KycStatusStateMachine::normalize('In Review'))->toBe('in_review')
        ->and(App\Support\KycStatusStateMachine::normalize('Approved'))->toBe('approved')
        ->and(App\Support\KycStatusStateMachine::normalize('Declined'))->toBe('rejected');
});

test('a v3 decline is recorded with the reason from its warnings, not lost to an error', function () {
    $user = App\Models\User::factory()->create();
    $check = App\Models\KycSubmission::query()->create([
        'user_id' => $user->id, 'level' => 'basic', 'tier' => 'basic', 'status' => 'in_review',
        'provider' => 'didit', 'provider_session_id' => 'sess-v3', 'document_type' => 'Passport',
        'document_number' => 'P-1', 'submitted_at' => now(),
    ]);
    $raw = json_encode([
        'event_id' => 'evt-1', 'webhook_type' => 'status.updated', 'session_id' => 'sess-v3',
        'status' => 'Declined', 'vendor_data' => 'nyzen_user_'.$user->id, 'metadata' => new stdClass,
        'decision' => [
            'id_verifications' => [['node_id' => 'n1', 'status' => 'Declined', 'warnings' => [
                ['risk' => 'DOCUMENT_EXPIRED', 'short_description' => 'The document has expired.'],
            ]]],
            'liveness_checks' => [['node_id' => 'n2', 'status' => 'Approved', 'score' => 91.0, 'warnings' => []]],
        ],
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

    $this->call('POST', '/api/v1/kyc/didit/webhook', [], [], [], [
        'CONTENT_TYPE' => 'application/json',
        'HTTP_ACCEPT' => 'application/json',
        'HTTP_X_TIMESTAMP' => (string) time(),
        'HTTP_X_SIGNATURE_V2' => diditSign($raw),
    ], $raw)->assertSuccessful();

    $fresh = $check->fresh();
    expect($fresh->status)->toBe('rejected')
        ->and((string) $fresh->rejection_reason)->toContain('expired');
});

test('event types we don’t act on are acknowledged, so Didit doesn’t retry them', function (string $type) {
    $raw = json_encode(['event_id' => 'evt-'.$type, 'webhook_type' => $type, 'vendor_data' => 'nyzen_user_1', 'status' => 'Approved'], JSON_UNESCAPED_SLASHES);

    $this->call('POST', '/api/v1/kyc/didit/webhook', [], [], [], [
        'CONTENT_TYPE' => 'application/json',
        'HTTP_ACCEPT' => 'application/json',
        'HTTP_X_TIMESTAMP' => (string) time(),
        'HTTP_X_SIGNATURE_V2' => diditSign($raw),
    ], $raw)->assertSuccessful();
})->with(['user.status.updated', 'user.data.updated', 'activity.created', 'transaction.created']);

test('a failed signature is logged without the body', function () {
    Illuminate\Support\Facades\Log::spy();

    $this->postJson('/api/v1/kyc/didit/webhook', ['session_id' => 's-9', 'status' => 'Approved', 'decision' => ['id_verifications' => [['document_number' => 'P123']]]], [
        'X-Timestamp' => (string) time(),
        'X-Signature-V2' => str_repeat('a', 64),
    ])->assertUnauthorized();

    Illuminate\Support\Facades\Log::shouldHaveReceived('warning')->withArgs(
        fn ($message, $context) => $message === 'Didit webhook signature failed.'
            && $context['session_id'] === 's-9'
            && ! str_contains(json_encode($context), 'P123'),
    );
});
