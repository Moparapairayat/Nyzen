<?php

use App\Models\KycSubmission;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

/*
 * Opening the identity check and leaving before sending it is not "in review": it doesn't get
 * escalated as stuck, and Home asks to finish it rather than saying it's being checked.
 */

beforeEach(function () {
    Http::fake();
    config(['services.didit.api_key' => '']);
});

function openedCheck(User $user, string $status, int $minutesAgo): KycSubmission
{
    return KycSubmission::query()->create([
        'user_id' => $user->id,
        'level' => 'basic',
        'tier' => 'basic',
        'status' => $status,
        'provider' => 'didit',
        'provider_session_id' => 'didit-'.$status,
        'document_type' => 'Passport',
        'document_number' => 'P-1',
        'submitted_at' => now()->subMinutes($minutesAgo),
        'status_changed_at' => now()->subMinutes($minutesAgo),
    ]);
}

test('a check opened and left an hour ago is not escalated as stuck', function () {
    $user = User::factory()->create();
    $check = openedCheck($user, 'session_created', 60);

    $this->actingAs($user, 'sanctum')->getJson('/api/v1/kyc/didit/session')->assertOk();

    expect($check->fresh()->status)->toBe('session_created')
        ->and((bool) $check->fresh()->escalation_required)->toBeFalse();
});

test('Home shows a check that was opened but not sent as unfinished, not in review', function () {
    $user = User::factory()->create();
    openedCheck($user, 'session_created', 5);

    $this->actingAs($user, 'sanctum')->getJson('/api/v1/dashboard')
        ->assertOk()
        ->assertJsonPath('user.kv', 4);
});

test('a check actually sent and waiting too long is still escalated', function () {
    $user = User::factory()->create();
    $check = openedCheck($user, 'in_review', 60);

    $this->actingAs($user, 'sanctum')->getJson('/api/v1/kyc/didit/session')->assertOk();

    expect($check->fresh()->status)->toBe('escalated');
});
