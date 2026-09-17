<?php

namespace Tests\Feature;

use App\Models\KycSubmission;
use App\Models\KycWebhookEvent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\TestCase;

#[RequiresPhpExtension('pdo_sqlite')]
class KycWebhookFlowTest extends TestCase
{
    use RefreshDatabase;

    public function test_webhook_processes_submission_and_blocks_duplicate_payload(): void
    {
        $user = User::factory()->create();
        $submission = KycSubmission::query()->create([
            'user_id' => $user->id,
            'level' => 'basic',
            'tier' => 'basic',
            'status' => 'in_review',
            'provider' => 'didit',
            'provider_session_id' => 'didit-session-001',
            'document_type' => 'Passport',
            'document_number' => 'P-001',
            'submitted_at' => now()->subMinutes(5),
            'status_changed_at' => now()->subMinutes(5),
        ]);

        $payload = [
            'event_id' => 'evt_kyc_1',
            'session_id' => 'didit-session-001',
            'status' => 'approved',
            'decision' => 'approved',
        ];

        $this->postJson('/api/v1/kyc/didit/webhook', $payload)
            ->assertOk()
            ->assertJson([
                'message' => 'Webhook processed successfully.',
            ]);

        $this->assertDatabaseHas('kyc_submissions', [
            'id' => $submission->id,
            'status' => 'approved',
            'provider_status' => 'approved',
            'provider_decision' => 'approved',
        ]);

        $this->assertDatabaseHas('kyc_webhook_events', [
            'provider' => 'didit',
            'event_id' => 'evt_kyc_1',
            'session_id' => 'didit-session-001',
            'status' => 'processed',
            'kyc_submission_id' => $submission->id,
        ]);

        $this->postJson('/api/v1/kyc/didit/webhook', $payload)
            ->assertStatus(202)
            ->assertJson([
                'message' => 'Duplicate webhook ignored.',
            ]);

        $this->assertSame(1, KycWebhookEvent::query()->count());
    }

    public function test_webhook_without_session_is_accepted_as_ignored(): void
    {
        $this->postJson('/api/v1/kyc/didit/webhook', [
            'event_id' => 'evt_kyc_2',
            'status' => 'approved',
        ])->assertStatus(202);

        $this->assertDatabaseHas('kyc_webhook_events', [
            'provider' => 'didit',
            'event_id' => 'evt_kyc_2',
            'status' => 'ignored',
        ]);
    }
}
