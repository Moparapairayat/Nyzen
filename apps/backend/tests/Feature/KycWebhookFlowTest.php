<?php

namespace Tests\Feature;

use App\Models\KycSubmission;
use App\Models\KycWebhookEvent;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\RequiresPhpExtension;
use Tests\TestCase;

#[RequiresPhpExtension('pdo_sqlite')]
class KycWebhookFlowTest extends TestCase
{
    use RefreshDatabase;

    private const SECRET = 'test-didit-webhook-secret';

    protected function setUp(): void
    {
        parent::setUp();

        // The same secret whatever the local .env holds, so these tests sign like Didit does.
        config(['services.didit.webhook_secret' => self::SECRET]);
    }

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

        $this->postSigned($payload)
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

        $this->postSigned($payload)
            ->assertStatus(202)
            ->assertJson([
                'message' => 'Duplicate webhook ignored.',
            ]);

        $this->assertSame(1, KycWebhookEvent::query()->count());
    }

    public function test_webhook_without_session_is_accepted_as_ignored(): void
    {
        $this->postSigned([
            'event_id' => 'evt_kyc_2',
            'status' => 'approved',
        ])->assertStatus(202);

        $this->assertDatabaseHas('kyc_webhook_events', [
            'provider' => 'didit',
            'event_id' => 'evt_kyc_2',
            'status' => 'ignored',
        ]);
    }

    public function test_webhook_with_a_missing_or_wrong_signature_is_rejected(): void
    {
        $user = User::factory()->create();
        $submission = KycSubmission::query()->create([
            'user_id' => $user->id,
            'level' => 'basic',
            'tier' => 'basic',
            'status' => 'in_review',
            'provider' => 'didit',
            'provider_session_id' => 'didit-session-009',
            'submitted_at' => now()->subMinutes(5),
            'status_changed_at' => now()->subMinutes(5),
        ]);
        $payload = ['event_id' => 'evt_kyc_9', 'session_id' => 'didit-session-009', 'status' => 'approved'];

        $this->postJson('/api/v1/kyc/didit/webhook', $payload)->assertUnauthorized();

        $this->postJson('/api/v1/kyc/didit/webhook', $payload, [
            'X-Timestamp' => (string) time(),
            'X-Signature-V2' => hash_hmac('sha256', $this->canonical($payload), 'someone-elses-secret'),
        ])->assertUnauthorized();

        // A signature that was right once is refused when it's too old to trust.
        $this->postJson('/api/v1/kyc/didit/webhook', $payload, [
            'X-Timestamp' => (string) (time() - 3600),
            'X-Signature-V2' => hash_hmac('sha256', $this->canonical($payload), self::SECRET),
        ])->assertUnauthorized();

        $this->assertDatabaseHas('kyc_submissions', ['id' => $submission->id, 'status' => 'in_review']);
        $this->assertSame(0, KycWebhookEvent::query()->count());
    }

    /**
     * @param  array<string, mixed>  $payload
     */
    private function postSigned(array $payload): TestResponse
    {
        return $this->postJson('/api/v1/kyc/didit/webhook', $payload, [
            'X-Timestamp' => (string) time(),
            'X-Signature-V2' => hash_hmac('sha256', $this->canonical($payload), self::SECRET),
        ]);
    }

    /**
     * Didit signs the body as JSON with every object's keys sorted.
     *
     * @param  array<string, mixed>  $payload
     */
    private function canonical(array $payload): string
    {
        $sort = function (mixed $value) use (&$sort): mixed {
            if (! is_array($value)) {
                return $value;
            }
            if (! array_is_list($value)) {
                ksort($value);
            }

            return array_map($sort, $value);
        };

        return (string) json_encode($sort($payload), JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }
}
