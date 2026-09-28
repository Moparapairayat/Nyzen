<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\KycSubmission;
use App\Models\KycWebhookEvent;
use App\Models\User;
use App\Services\DiditService;
use App\Services\UserNotificationService;
use App\Support\KycAccessLogger;
use App\Support\KycReasonMapper;
use App\Support\KycRiskEvaluator;
use App\Support\KycStatusStateMachine;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;

class KycController extends Controller
{
    public function __construct(private readonly UserNotificationService $notifications) {}

    public function index(Request $request): JsonResponse
    {
        $items = KycSubmission::query()
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->paginate((int) $request->integer('per_page', 20));

        $items->setCollection(
            $items->getCollection()->map(function (KycSubmission $row): array {
                $data = $row->toArray();
                $data['didit'] = $this->serializeDidit($row);

                return $data;
            }),
        );

        return response()->json($items);
    }

    public function show(Request $request, KycSubmission $kycSubmission): JsonResponse
    {
        if ($kycSubmission->user_id !== $request->user()->id) {
            return response()->json([
                'message' => 'KYC submission not found',
            ], 404);
        }

        KycAccessLogger::log('kyc_show', $kycSubmission, $request);

        return response()->json([
            'kyc' => $kycSubmission,
            'didit' => $this->serializeDidit($kycSubmission),
        ]);
    }

    public function submit(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'level' => ['nullable', 'string', 'max:40'],
            'tier' => ['nullable', 'string', 'in:'.implode(',', (array) config('kyc.tiers', ['basic', 'advanced']))],
            'document_type' => ['required', 'string', 'max:80'],
            'document_number' => ['required', 'string', 'max:120'],
            'front_image_path' => ['nullable', 'string', 'max:255'],
            'back_image_path' => ['nullable', 'string', 'max:255'],
            'selfie_path' => ['nullable', 'string', 'max:255'],
        ]);

        $status = 'in_review';
        $submission = KycSubmission::create([
            'user_id' => $request->user()->id,
            'level' => $validated['level'] ?? 'basic',
            'tier' => strtolower((string) ($validated['tier'] ?? 'basic')),
            'status' => $status,
            'document_type' => $validated['document_type'],
            'document_number' => $validated['document_number'],
            'front_image_path' => $validated['front_image_path'] ?? null,
            'back_image_path' => $validated['back_image_path'] ?? null,
            'selfie_path' => $validated['selfie_path'] ?? null,
            'submitted_at' => now(),
            'status_changed_at' => now(),
            'status_history' => [
                [
                    'from' => 'not_started',
                    'to' => $status,
                    'source' => 'manual_submit',
                    'at' => now()->toIso8601String(),
                ],
            ],
        ]);

        KycAccessLogger::log('kyc_submit', $submission, $request, meta: [
            'tier' => $submission->tier,
            'status' => $submission->status,
        ]);

        return response()->json([
            'message' => 'KYC submitted successfully',
            'kyc' => $submission,
            'didit' => $this->serializeDidit($submission),
        ], 201);
    }

    public function resubmit(Request $request, KycSubmission $kycSubmission): JsonResponse
    {
        if ($kycSubmission->user_id !== $request->user()->id) {
            return response()->json([
                'message' => 'KYC submission not found',
            ], 404);
        }

        $validated = $request->validate([
            'tier' => ['nullable', 'string', 'in:'.implode(',', (array) config('kyc.tiers', ['basic', 'advanced']))],
            'document_type' => ['nullable', 'string', 'max:80'],
            'document_number' => ['nullable', 'string', 'max:120'],
            'front_image_path' => ['nullable', 'string', 'max:255'],
            'back_image_path' => ['nullable', 'string', 'max:255'],
            'selfie_path' => ['nullable', 'string', 'max:255'],
        ]);

        $nextStatus = $this->transitionStatus($kycSubmission, 'session_created', 'resubmit');
        $statusHistory = $this->appendStatusHistory(
            $kycSubmission,
            $this->normalizeStatus((string) $kycSubmission->status),
            $nextStatus,
            'resubmit',
        );

        $kycSubmission->update([
            'tier' => strtolower((string) ($validated['tier'] ?? $kycSubmission->tier ?? 'basic')),
            'document_type' => $validated['document_type'] ?? $kycSubmission->document_type,
            'document_number' => $validated['document_number'] ?? $kycSubmission->document_number,
            'front_image_path' => $validated['front_image_path'] ?? $kycSubmission->front_image_path,
            'back_image_path' => $validated['back_image_path'] ?? $kycSubmission->back_image_path,
            'selfie_path' => $validated['selfie_path'] ?? $kycSubmission->selfie_path,
            'status' => $nextStatus,
            'submitted_at' => now(),
            'status_changed_at' => now(),
            'status_history' => $statusHistory,
            'provider_status' => null,
            'provider_decision' => null,
            'reviewed_at' => null,
            'reviewed_by' => null,
            'rejection_reason' => null,
            'rejection_reason_code' => null,
            'rejection_reason_i18n' => null,
            'escalation_required' => false,
            'escalation_reason' => null,
            'risk_score' => 0,
            'risk_level' => 'low',
            'risk_flags' => null,
        ]);

        KycAccessLogger::log('kyc_resubmit', $kycSubmission, $request, meta: [
            'status' => $nextStatus,
            'tier' => $kycSubmission->tier,
        ]);

        return response()->json([
            'message' => 'KYC resubmitted successfully',
            'kyc' => $kycSubmission->fresh(),
            'didit' => $this->serializeDidit($kycSubmission->fresh() ?? $kycSubmission),
        ]);
    }

    public function diditSessionStart(Request $request, DiditService $diditService): JsonResponse
    {
        $validated = $request->validate([
            'force_new' => ['nullable', 'boolean'],
            'tier' => ['nullable', 'string', 'in:'.implode(',', (array) config('kyc.tiers', ['basic', 'advanced']))],
        ]);
        $forceNew = (bool) ($validated['force_new'] ?? false);
        $tier = strtolower((string) ($validated['tier'] ?? 'basic'));
        $user = $request->user();

        $submission = KycSubmission::query()
            ->where('user_id', $user->id)
            ->latest('id')
            ->first();

        if (! $submission instanceof KycSubmission) {
            $submission = KycSubmission::create([
                'user_id' => $user->id,
                'level' => 'basic',
                'tier' => $tier,
                'status' => 'not_started',
                'status_changed_at' => now(),
                'provider' => 'didit',
                'document_type' => 'didit_session',
                'document_number' => 'DIDIT-'.strtoupper((string) dechex(time())),
                'status_history' => [],
            ]);
        } elseif ($submission->tier !== $tier) {
            $submission->update(['tier' => $tier]);
        }

        $normalizedStatus = $this->normalizeStatus((string) ($submission->status ?: 'not_started'));
        if (! $forceNew && $normalizedStatus === 'approved') {
            KycAccessLogger::log('kyc_start_skip_approved', $submission, $request);

            return response()->json([
                'message' => 'KYC already approved.',
                'session_id' => $submission->provider_session_id,
                'session_token' => $submission->provider_session_token,
                'verification_url' => $submission->provider_verification_url,
                'provider_status' => $submission->provider_status,
                'decision' => $submission->provider_decision,
                'kyc_status' => $submission->status,
                'didit' => $this->serializeDidit($submission),
            ]);
        }

        if (
            ! $forceNew
            && strtolower((string) $submission->provider) === 'didit'
            && trim((string) $submission->provider_session_id) !== ''
            && ! KycStatusStateMachine::isTerminal($normalizedStatus)
        ) {
            KycAccessLogger::log('kyc_start_reuse_session', $submission, $request);

            return response()->json([
                'message' => 'Reusing active Didit session.',
                'session_id' => $submission->provider_session_id,
                'session_token' => $submission->provider_session_token,
                'verification_url' => $submission->provider_verification_url,
                'provider_status' => $submission->provider_status,
                'decision' => $submission->provider_decision,
                'kyc_status' => $submission->status,
                'didit' => $this->serializeDidit($submission),
            ]);
        }

        try {
            $session = $diditService->createSession($user, [
                'kyc_submission_id' => $submission->id,
                'tier' => $tier,
            ]);
        } catch (\RuntimeException $exception) {
            throw ValidationException::withMessages([
                'kyc' => [$exception->getMessage()],
            ]);
        }

        $sessionId = trim((string) (
            data_get($session, 'session_id')
            ?: data_get($session, 'id')
            ?: data_get($session, 'session.id')
            ?: ''
        ));
        $sessionToken = trim((string) (
            data_get($session, 'session_token')
            ?: data_get($session, 'token')
            ?: data_get($session, 'session.token')
            ?: ''
        ));
        $verificationUrl = trim((string) (
            data_get($session, 'url')
            ?: data_get($session, 'session_url')
            ?: data_get($session, 'verification_url')
            ?: data_get($session, 'hosted_url')
            ?: data_get($session, 'redirect_url')
            ?: data_get($session, 'session.url')
            ?: ''
        ));

        if ($sessionToken === '' && $verificationUrl !== '') {
            $sessionToken = $this->extractDiditSessionTokenFromUrl($verificationUrl) ?? '';
        }

        if ($sessionId === '') {
            throw ValidationException::withMessages([
                'kyc' => ['Didit response did not include a session ID.'],
            ]);
        }

        $providerStatus = trim((string) (
            data_get($session, 'status')
            ?: data_get($session, 'session.status')
            ?: 'created'
        ));

        $nextStatus = $this->mapProviderStatusToLifecycle('', $providerStatus);
        $nextStatus = $this->transitionStatus($submission, $nextStatus, 'session_start');
        $statusHistory = $this->appendStatusHistory(
            $submission,
            $this->normalizeStatus((string) $submission->status),
            $nextStatus,
            'session_start',
        );

        $history = is_array($submission->provider_payload) ? $submission->provider_payload : [];
        $history[] = [
            'source' => 'session_create',
            'payload' => $this->sanitizePayload(Arr::only($session, [
                'status',
                'session_id',
                'id',
                'url',
                'session_url',
                'verification_url',
                'hosted_url',
            ])),
            'updated_at' => now()->toIso8601String(),
        ];
        $history = array_slice($history, -20);

        // The risk is kept on record (escalation_required below), but a session only just opened
        // has nothing to review: it is escalated once the person actually sends their check.
        $risk = KycRiskEvaluator::evaluate($user, $session, null, $request);

        $submission->update([
            'tier' => $tier,
            'provider' => 'didit',
            'provider_session_id' => $sessionId,
            'provider_session_token' => $sessionToken !== '' ? $sessionToken : null,
            'provider_verification_url' => $verificationUrl !== '' ? $verificationUrl : null,
            'provider_reference_id' => (string) (
                data_get($session, 'reference_id')
                ?: data_get($session, 'reference')
                ?: ''
            ) ?: null,
            'provider_status' => $providerStatus,
            'provider_decision' => null,
            'provider_payload' => $history,
            'provider_payload_encrypted' => Crypt::encryptString(
                json_encode($session, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
            ),
            'status' => $nextStatus,
            'status_history' => $statusHistory,
            'status_changed_at' => now(),
            'submitted_at' => $submission->submitted_at ?? now(),
            'reviewed_at' => null,
            'reviewed_by' => null,
            'rejection_reason' => null,
            'rejection_reason_code' => null,
            'rejection_reason_i18n' => null,
            'last_provider_sync_at' => now(),
            'risk_score' => (int) $risk['score'],
            'risk_level' => (string) $risk['level'],
            'risk_flags' => $risk['flags'] !== [] ? $risk['flags'] : null,
            'escalation_required' => (bool) $risk['escalate'],
            'escalation_reason' => $risk['reason'],
            'retention_expires_at' => KycStatusStateMachine::isTerminal($nextStatus) ? $this->retentionExpiryAt() : null,
        ]);

        KycAccessLogger::log('kyc_session_started', $submission, $request, meta: [
            'status' => $nextStatus,
            'risk_score' => $risk['score'],
            'escalated' => $risk['escalate'],
            'tier' => $tier,
        ]);

        return response()->json([
            'message' => 'Didit session created successfully.',
            'session_id' => $submission->provider_session_id,
            'session_token' => $submission->provider_session_token,
            'verification_url' => $submission->provider_verification_url,
            'provider_status' => $submission->provider_status,
            'decision' => $submission->provider_decision,
            'kyc_status' => $submission->status,
            'didit' => $this->serializeDidit($submission),
        ]);
    }

    public function diditSessionStatus(Request $request, DiditService $diditService): JsonResponse
    {
        $validated = $request->validate([
            'refresh' => ['nullable', 'boolean'],
        ]);

        $submission = KycSubmission::query()
            ->where('user_id', $request->user()->id)
            ->where('provider', 'didit')
            ->latest('id')
            ->first();

        if (! $submission instanceof KycSubmission) {
            return response()->json([
                'message' => 'Didit session has not been started.',
                'session_id' => null,
                'session_token' => null,
                'verification_url' => null,
                'provider_status' => null,
                'decision' => null,
                'kyc_status' => 'not_started',
                'didit' => null,
            ]);
        }

        if ((bool) ($validated['refresh'] ?? false) && trim((string) $submission->provider_session_id) !== '') {
            $sessionPayload = null;
            $decisionPayload = null;

            try {
                $decisionPayload = $diditService->retrieveSessionDecision((string) $submission->provider_session_id);
            } catch (\RuntimeException $exception) {
                Log::warning('Didit decision refresh failed.', [
                    'session_id' => $submission->provider_session_id,
                    'kyc_submission_id' => $submission->id,
                    'error' => $exception->getMessage(),
                ]);
            }

            if (! is_array($decisionPayload)) {
                try {
                    $sessionPayload = $diditService->retrieveSession((string) $submission->provider_session_id);
                } catch (\RuntimeException $exception) {
                    Log::warning('Didit session refresh failed.', [
                        'session_id' => $submission->provider_session_id,
                        'kyc_submission_id' => $submission->id,
                        'error' => $exception->getMessage(),
                    ]);
                }
            }

            if (is_array($sessionPayload) || is_array($decisionPayload)) {
                $this->applyDiditState(
                    $submission,
                    is_array($sessionPayload) ? $sessionPayload : null,
                    is_array($decisionPayload) ? $decisionPayload : null,
                    false,
                    $request,
                );
            }
        }

        $fresh = $submission->fresh() ?? $submission;
        $status = $this->normalizeStatus((string) $fresh->status);
        $stuckMinutes = max((int) config('kyc.risk.review_stuck_minutes', 20), 5);
        $isStuck = $status === 'in_review'
            && optional($fresh->status_changed_at ?? $fresh->submitted_at)->lt(now()->subMinutes($stuckMinutes));
        if ($isStuck && ! $fresh->escalation_required) {
            $escalated = $this->transitionStatus($fresh, 'escalated', 'auto_stuck');
            $history = $this->appendStatusHistory($fresh, $status, $escalated, 'auto_stuck');
            $fresh->update([
                'status' => $escalated,
                'status_history' => $history,
                'status_changed_at' => now(),
                'escalation_required' => true,
                'escalation_reason' => 'review_timeout',
            ]);
            $fresh = $fresh->fresh() ?? $fresh;
        }

        KycAccessLogger::log('kyc_status_check', $fresh, $request, meta: [
            'refresh' => (bool) ($validated['refresh'] ?? false),
            'status' => $fresh->status,
        ]);

        return response()->json([
            'message' => 'Didit session status loaded.',
            'session_id' => $fresh->provider_session_id,
            'session_token' => $fresh->provider_session_token,
            'verification_url' => $fresh->provider_verification_url,
            'provider_status' => $fresh->provider_status,
            'decision' => $fresh->provider_decision,
            'kyc_status' => $fresh->status,
            'didit' => $this->serializeDidit($fresh),
        ]);
    }

    public function diditWebhook(Request $request, DiditService $diditService): JsonResponse
    {
        $payload = $request->json()->all();
        if (! is_array($payload)) {
            return response()->json([
                'message' => 'Invalid webhook payload.',
            ], 422);
        }

        // Without a secret nothing can be trusted: refuse rather than take any "Approved" at its word.
        if (! $diditService->isWebhookSecretConfigured()) {
            return response()->json(['message' => 'Webhook secret is not configured.'], 503);
        }

        if (
            ! $diditService->verifyWebhookSignature(
                rawBody: $request->getContent(),
                timestampHeader: $request->header('X-Timestamp'),
                signatureV2Header: $request->header('X-Signature-V2'),
            )
        ) {
            // Enough to match it with Didit's Deliveries tab, without the body itself: it holds
            // ID-document data that has no place in a log.
            $sentAt = (int) $request->header('X-Timestamp');
            Log::warning('Didit webhook signature failed.', [
                'session_id' => data_get($payload, 'session_id'),
                'event_id' => data_get($payload, 'event_id'),
                'webhook_type' => data_get($payload, 'webhook_type'),
                'has_signature_v2' => $request->headers->has('X-Signature-V2'),
                'clock_skew_seconds' => $sentAt > 0 ? time() - $sentAt : null,
                'body_sha256' => hash('sha256', $request->getContent()),
            ]);

            return response()->json([
                'message' => 'Invalid webhook signature.',
            ], 401);
        }

        $eventId = $this->deriveWebhookEventId($payload);
        $eventHash = $this->payloadHash($payload);
        $provider = 'didit';

        $existingByHash = KycWebhookEvent::query()
            ->where('provider', $provider)
            ->where('event_hash', $eventHash)
            ->first();
        if ($existingByHash) {
            return response()->json([
                'message' => 'Duplicate webhook ignored.',
            ], 202);
        }

        if ($eventId !== null) {
            $existingById = KycWebhookEvent::query()
                ->where('provider', $provider)
                ->where('event_id', $eventId)
                ->first();
            if ($existingById) {
                return response()->json([
                    'message' => 'Duplicate webhook event ID ignored.',
                ], 202);
            }
        }

        $sessionId = trim((string) (
            data_get($payload, 'session_id')
            ?: data_get($payload, 'session.id')
            ?: data_get($payload, 'session.session_id')
            ?: ''
        ));

        $event = KycWebhookEvent::query()->create([
            'provider' => $provider,
            'event_id' => $eventId,
            'event_hash' => $eventHash,
            'session_id' => $sessionId !== '' ? $sessionId : null,
            'status' => 'received',
            'payload' => $this->sanitizePayload($payload),
            'received_at' => now(),
        ]);

        if ($sessionId === '') {
            $event->update([
                'status' => 'ignored',
                'processed_at' => now(),
            ]);

            return response()->json([
                'message' => 'Webhook accepted. Session ID not found.',
            ], 202);
        }

        $submission = KycSubmission::query()
            ->where('provider', 'didit')
            ->where('provider_session_id', $sessionId)
            ->latest('id')
            ->first();

        if (! $submission instanceof KycSubmission) {
            $event->update([
                'status' => 'ignored',
                'processed_at' => now(),
            ]);

            return response()->json([
                'message' => 'Webhook accepted. No matching KYC submission found.',
            ], 202);
        }

        $sessionPayload = is_array(data_get($payload, 'session'))
            ? (array) data_get($payload, 'session')
            : $payload;
        $decisionPayload = is_array(data_get($payload, 'decision'))
            ? (array) data_get($payload, 'decision')
            : (
                is_array(data_get($payload, 'result'))
                    ? (array) data_get($payload, 'result')
                    : null
            );

        $this->applyDiditState(
            $submission,
            $sessionPayload,
            $decisionPayload,
            true,
            $request,
            $eventId,
            $eventHash,
        );

        $event->update([
            'status' => 'processed',
            'processed_at' => now(),
            'user_id' => $submission->user_id,
            'kyc_submission_id' => $submission->id,
        ]);

        KycAccessLogger::log('kyc_webhook_processed', $submission, $request, 'system', null, [
            'event_id' => $eventId,
            'event_hash' => $eventHash,
        ]);

        return response()->json([
            'message' => 'Webhook processed successfully.',
        ]);
    }

    public function diditCallback(): JsonResponse
    {
        return response()->json([
            'message' => 'Verification flow completed. You can return to NyZen app.',
        ]);
    }

    public function monitoring(Request $request): JsonResponse
    {
        if ($forbidden = $this->ensureAdmin($request)) {
            return $forbidden;
        }

        $total = KycSubmission::query()->count();
        $statusCounts = KycSubmission::query()
            ->selectRaw('status, COUNT(*) as aggregate')
            ->groupBy('status')
            ->pluck('aggregate', 'status')
            ->toArray();
        $tierCounts = KycSubmission::query()
            ->selectRaw('tier, COUNT(*) as aggregate')
            ->groupBy('tier')
            ->pluck('aggregate', 'tier')
            ->toArray();
        $riskCounts = KycSubmission::query()
            ->selectRaw('risk_level, COUNT(*) as aggregate')
            ->groupBy('risk_level')
            ->pluck('aggregate', 'risk_level')
            ->toArray();
        $escalated = KycSubmission::query()->where('escalation_required', true)->count();

        $approvedRows = KycSubmission::query()
            ->where('status', 'approved')
            ->whereNotNull('submitted_at')
            ->whereNotNull('reviewed_at')
            ->limit(5000)
            ->get(['submitted_at', 'reviewed_at']);
        $avgApprovalMinutes = 0.0;
        if ($approvedRows->isNotEmpty()) {
            $sum = $approvedRows->sum(function (KycSubmission $row): int {
                return (int) abs((int) optional($row->reviewed_at)->diffInMinutes($row->submitted_at));
            });
            $avgApprovalMinutes = round($sum / $approvedRows->count(), 2);
        }

        $stuckMinutes = max((int) config('kyc.risk.review_stuck_minutes', 20), 5);
        $stuckCount = KycSubmission::query()
            ->whereIn('status', ['session_created', 'in_review', 'escalated'])
            ->where(function ($query) use ($stuckMinutes): void {
                $query->where('updated_at', '<=', now()->subMinutes($stuckMinutes))
                    ->orWhere('submitted_at', '<=', now()->subMinutes($stuckMinutes));
            })
            ->count();

        $webhookStats = [
            'total' => KycWebhookEvent::query()->count(),
            'processed' => KycWebhookEvent::query()->where('status', 'processed')->count(),
            'ignored' => KycWebhookEvent::query()->where('status', 'ignored')->count(),
            'last_received_at' => optional(
                KycWebhookEvent::query()->latest('received_at')->value('received_at'),
            )?->toIso8601String(),
        ];

        return response()->json([
            'summary' => [
                'total_submissions' => $total,
                'escalated' => $escalated,
                'stuck' => $stuckCount,
                'avg_approval_minutes' => $avgApprovalMinutes,
            ],
            'breakdown' => [
                'status' => $statusCounts,
                'tier' => $tierCounts,
                'risk' => $riskCounts,
            ],
            'webhooks' => $webhookStats,
            'generated_at' => now()->toIso8601String(),
        ]);
    }

    public function providerHealth(Request $request, DiditService $diditService): JsonResponse
    {
        if ($forbidden = $this->ensureAdmin($request)) {
            return $forbidden;
        }

        return response()->json([
            'didit' => $diditService->health(),
            'generated_at' => now()->toIso8601String(),
        ]);
    }

    private function ensureAdmin(Request $request): ?JsonResponse
    {
        $role = strtolower(trim((string) ($request->user()?->role ?? '')));
        if (! in_array($role, ['admin', 'super_admin'], true)) {
            return response()->json([
                'message' => 'Forbidden',
            ], 403);
        }

        return null;
    }

    private function serializeDidit(KycSubmission $submission): array
    {
        $status = $this->normalizeStatus((string) $submission->status);
        $resolution = $this->resolutionFromSubmission($submission);
        $canRetry = in_array($status, ['rejected', 'expired'], true);

        return [
            'session_id' => $submission->provider_session_id,
            'session_token' => $submission->provider_session_token,
            'verification_url' => $submission->provider_verification_url,
            'reference_id' => $submission->provider_reference_id,
            'provider_status' => $submission->provider_status,
            'decision' => $submission->provider_decision,
            'status' => $status,
            'tier' => $submission->tier ?: 'basic',
            'risk' => [
                'score' => (int) ($submission->risk_score ?? 0),
                'level' => (string) ($submission->risk_level ?? 'low'),
                'flags' => is_array($submission->risk_flags) ? array_values($submission->risk_flags) : [],
                'escalated' => (bool) $submission->escalation_required,
                'escalation_reason' => $submission->escalation_reason,
            ],
            'resolution' => $resolution,
            'can_retry' => $canRetry,
            'next_action' => $canRetry ? 'resubmit' : ($status === 'approved' ? 'completed' : 'wait'),
            'last_webhook_at' => optional($submission->provider_last_webhook_at)->toIso8601String(),
            'last_sync_at' => optional($submission->last_provider_sync_at)->toIso8601String(),
        ];
    }

    /**
     * @return array{code:?string,en:?string,bn:?string,tips:list<string>}
     */
    private function resolutionFromSubmission(KycSubmission $submission): array
    {
        $i18n = is_array($submission->rejection_reason_i18n) ? $submission->rejection_reason_i18n : [];
        $tipsRaw = $i18n['tips'] ?? [];
        $tips = [];
        if (is_array($tipsRaw)) {
            foreach ($tipsRaw as $tip) {
                $clean = trim((string) $tip);
                if ($clean !== '') {
                    $tips[] = $clean;
                }
            }
        }

        return [
            'code' => $submission->rejection_reason_code,
            'en' => isset($i18n['en']) ? (string) $i18n['en'] : null,
            'bn' => isset($i18n['bn']) ? (string) $i18n['bn'] : null,
            'tips' => $tips,
        ];
    }

    private function extractDiditSessionTokenFromUrl(string $url): ?string
    {
        $url = trim($url);
        if ($url === '') {
            return null;
        }

        $query = parse_url($url, PHP_URL_QUERY);
        if (is_string($query) && $query !== '') {
            $queryParams = [];
            parse_str($query, $queryParams);
            if (is_array($queryParams)) {
                $queryToken = trim((string) (
                    $queryParams['session_token']
                    ?? $queryParams['token']
                    ?? ''
                ));
                if ($queryToken !== '') {
                    return $queryToken;
                }
            }
        }

        $path = (string) parse_url($url, PHP_URL_PATH);
        if ($path !== '' && preg_match('/\/session\/([^\/?#]+)/i', $path, $matches) === 1) {
            $pathToken = trim((string) urldecode($matches[1]));
            if ($pathToken !== '') {
                return $pathToken;
            }
        }

        return null;
    }

    /**
     * @param  array<string, mixed>|null  $sessionPayload
     * @param  array<string, mixed>|null  $decisionPayload
     */
    private function applyDiditState(
        KycSubmission $submission,
        ?array $sessionPayload,
        ?array $decisionPayload,
        bool $isWebhook,
        ?Request $request = null,
        ?string $eventId = null,
        ?string $eventHash = null,
    ): void {
        // Only text counts: in v3 "decision" is an object of module results, and casting it to a
        // string would throw and lose the webhook.
        $rawStatus = $this->firstText(
            data_get($decisionPayload, 'status'),
            data_get($sessionPayload, 'status'),
            data_get($sessionPayload, 'session.status'),
            data_get($sessionPayload, 'result.status'),
        );
        $rawDecision = $this->firstText(
            data_get($decisionPayload, 'decision'),
            data_get($decisionPayload, 'result'),
            data_get($sessionPayload, 'decision'),
            data_get($sessionPayload, 'result.decision'),
        );
        $rawReason = $this->firstText(
            data_get($decisionPayload, 'reason'),
            data_get($decisionPayload, 'message'),
            data_get($decisionPayload, 'detail'),
            data_get($sessionPayload, 'reason'),
            data_get($sessionPayload, 'message'),
            $this->firstDiditWarning($decisionPayload),
            $this->firstDiditWarning($sessionPayload),
        );

        $currentStatus = $this->normalizeStatus((string) $submission->status);
        $nextStatus = $this->mapProviderStatusToLifecycle($rawDecision, $rawStatus);
        $nextStatus = $this->transitionStatus($submission, $nextStatus, $isWebhook ? 'webhook' : 'sync');

        /** @var User|null $user */
        $user = $submission->relationLoaded('user')
            ? $submission->user
            : User::query()->find($submission->user_id);
        $risk = $user
            ? KycRiskEvaluator::evaluate($user, $sessionPayload, $decisionPayload, $request)
            : [
                'score' => 0,
                'level' => 'low',
                'escalate' => false,
                'flags' => [],
                'reason' => null,
            ];
        if ($risk['escalate'] && $nextStatus === 'in_review') {
            $nextStatus = $this->transitionStatus($submission, 'escalated', 'risk_escalation');
        }

        $statusHistory = $this->appendStatusHistory(
            $submission,
            $currentStatus,
            $nextStatus,
            $isWebhook ? 'webhook' : 'sync',
        );

        $history = is_array($submission->provider_payload) ? $submission->provider_payload : [];
        $history[] = $this->serializePayloadForHistory($sessionPayload, $decisionPayload, $isWebhook);
        $history = array_slice($history, -20);

        $sessionId = trim((string) (
            data_get($sessionPayload, 'session_id')
            ?: data_get($sessionPayload, 'session.id')
            ?: data_get($sessionPayload, 'session.session_id')
            ?: $submission->provider_session_id
            ?: ''
        ));
        $verificationUrl = trim((string) (
            data_get($sessionPayload, 'url')
            ?: data_get($sessionPayload, 'session_url')
            ?: data_get($sessionPayload, 'verification_url')
            ?: data_get($sessionPayload, 'hosted_url')
            ?: data_get($sessionPayload, 'redirect_url')
            ?: $submission->provider_verification_url
            ?: ''
        ));

        $reasonMap = KycReasonMapper::map($rawReason, $rawDecision, $rawStatus);
        $isRejected = $nextStatus === 'rejected';
        $isTerminal = KycStatusStateMachine::isTerminal($nextStatus);
        $payloadToEncrypt = [
            'session' => $sessionPayload,
            'decision' => $decisionPayload,
            'event_id' => $eventId,
            'event_hash' => $eventHash,
            'updated_at' => now()->toIso8601String(),
        ];

        $submission->update([
            'provider' => 'didit',
            'provider_session_id' => $sessionId !== '' ? $sessionId : $submission->provider_session_id,
            'provider_verification_url' => $verificationUrl !== '' ? $verificationUrl : $submission->provider_verification_url,
            'provider_status' => $rawStatus !== '' ? $rawStatus : $submission->provider_status,
            'provider_decision' => $rawDecision !== '' ? $rawDecision : $submission->provider_decision,
            'provider_payload' => $history,
            'provider_payload_encrypted' => Crypt::encryptString(
                json_encode($payloadToEncrypt, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE),
            ),
            'provider_last_webhook_at' => $isWebhook ? now() : $submission->provider_last_webhook_at,
            'last_provider_sync_at' => now(),
            'webhook_last_event_id' => $eventId ?? $submission->webhook_last_event_id,
            'webhook_last_event_hash' => $eventHash ?? $submission->webhook_last_event_hash,
            'status' => $nextStatus,
            'status_changed_at' => $currentStatus !== $nextStatus ? now() : $submission->status_changed_at,
            'status_history' => $statusHistory,
            'submitted_at' => $submission->submitted_at ?? now(),
            'reviewed_at' => $isTerminal ? now() : null,
            'rejection_reason' => $isRejected
                ? ($reasonMap['en'].($rawReason !== '' ? ' | Raw: '.$rawReason : ''))
                : null,
            'rejection_reason_code' => $isRejected ? $reasonMap['code'] : null,
            'rejection_reason_i18n' => $isRejected
                ? ['en' => $reasonMap['en'], 'bn' => $reasonMap['bn'], 'tips' => $reasonMap['tips']]
                : null,
            'risk_score' => (int) $risk['score'],
            'risk_level' => (string) $risk['level'],
            'risk_flags' => $risk['flags'] !== [] ? $risk['flags'] : null,
            'escalation_required' => (bool) $risk['escalate'],
            'escalation_reason' => $risk['reason'],
            'retention_expires_at' => $isTerminal ? $this->retentionExpiryAt() : null,
        ]);

        if ($currentStatus !== $nextStatus) {
            $this->sendKycStatusNotification($submission->fresh() ?? $submission, $nextStatus, $reasonMap['en'] ?? '');
        }
    }

    private function sendKycStatusNotification(KycSubmission $submission, string $status, string $reason = ''): void
    {
        $user = User::query()->find($submission->user_id);
        if (! $user instanceof User) {
            return;
        }

        $normalized = strtolower(trim($status));
        [$title, $message, $type] = match ($normalized) {
            'approved' => [
                'KYC approved',
                'Your identity verification is complete. NyZen account verification is now approved.',
                'kyc_approved',
            ],
            'rejected' => [
                'KYC needs attention',
                $reason !== ''
                    ? "Your verification was declined. Reason: {$reason}."
                    : 'Your verification was declined. Review the submitted details and resubmit.',
                'kyc_rejected',
            ],
            'in_review', 'submitted', 'processing' => [
                'KYC under review',
                'Your verification is now under review. We will notify you when a decision is available.',
                'kyc_under_review',
            ],
            'escalated' => [
                'KYC review escalated',
                'Your verification needs additional review. NyZen will notify you once it is resolved.',
                'kyc_escalated',
            ],
            default => ['', '', ''],
        };

        if ($title === '' || $message === '' || $type === '') {
            return;
        }

        $this->notifications->notify(
            $user,
            $title,
            $message,
            [
                'category' => 'system',
                'type' => $type,
                'status' => strtoupper($status),
                'kyc_submission_id' => $submission->id,
            ],
            [
                'category' => 'system',
                'type' => $type,
                'email_subject' => $title,
            ],
        );
    }

    private function mapProviderStatusToLifecycle(string $rawDecision, string $rawStatus): string
    {
        $candidate = KycStatusStateMachine::normalize($rawDecision !== '' ? $rawDecision : $rawStatus);
        $known = array_map(
            static fn ($item): string => KycStatusStateMachine::normalize((string) $item),
            (array) config('kyc.statuses', []),
        );

        if ($candidate === 'not_started') {
            return 'session_created';
        }

        return in_array($candidate, $known, true) ? $candidate : 'in_review';
    }

    private function transitionStatus(KycSubmission $submission, string $targetStatus, string $source): string
    {
        $current = $this->normalizeStatus((string) ($submission->status ?: config('kyc.initial_status', 'not_started')));
        $target = $this->normalizeStatus($targetStatus);

        if ($current === $target) {
            return $target;
        }

        if (! KycStatusStateMachine::canTransition($current, $target)) {
            Log::warning('Blocked invalid KYC status transition.', [
                'kyc_submission_id' => $submission->id,
                'from' => $current,
                'to' => $target,
                'source' => $source,
            ]);

            return $current;
        }

        return $target;
    }

    private function normalizeStatus(string $status): string
    {
        return KycStatusStateMachine::normalize($status);
    }

    /**
     * @return list<array<string,mixed>>
     */
    private function appendStatusHistory(KycSubmission $submission, string $from, string $to, string $source): array
    {
        $history = is_array($submission->status_history) ? $submission->status_history : [];

        if ($from !== $to) {
            $history[] = [
                'from' => $from,
                'to' => $to,
                'source' => $source,
                'at' => now()->toIso8601String(),
            ];
        }

        return array_slice($history, -50);
    }

    private function retentionExpiryAt(): Carbon
    {
        return now()->addDays(max((int) config('kyc.retention.pii_days', 90), 1));
    }

    /**
     * @param  array<string,mixed>|null  $sessionPayload
     * @param  array<string,mixed>|null  $decisionPayload
     * @return array<string,mixed>
     */
    private function serializePayloadForHistory(?array $sessionPayload, ?array $decisionPayload, bool $isWebhook): array
    {
        return array_filter([
            'source' => $isWebhook ? 'webhook' : 'sync',
            'session' => $this->sanitizePayload($sessionPayload),
            'decision' => $this->sanitizePayload($decisionPayload),
            'updated_at' => now()->toIso8601String(),
        ], static fn ($value) => $value !== null);
    }

    /**
     * @param  array<string,mixed>|null  $payload
     * @return array<string,mixed>|null
     */
    private function sanitizePayload(?array $payload): ?array
    {
        if (! is_array($payload)) {
            return null;
        }

        $result = [];
        foreach ($payload as $key => $value) {
            $stringKey = strtolower((string) $key);
            if (preg_match('/token|secret|password|document_number|selfie|image|photo|face|portrait/', $stringKey) === 1) {
                $result[(string) $key] = '[REDACTED]';

                continue;
            }

            if (is_array($value)) {
                $result[(string) $key] = array_is_list($value)
                    ? array_slice(array_map(function ($item) {
                        if (is_array($item)) {
                            return $this->sanitizePayload($item);
                        }
                        if (is_scalar($item)) {
                            return $this->safeString($item);
                        }

                        return null;
                    }, $value), 0, 40)
                    : $this->sanitizePayload($value);

                continue;
            }

            if (is_scalar($value)) {
                $result[(string) $key] = $this->safeString($value);
            }
        }

        return $result;
    }

    private function safeString(mixed $value): string|int|float|bool
    {
        if (is_bool($value) || is_int($value) || is_float($value)) {
            return $value;
        }

        $text = trim((string) $value);
        if ($text === '') {
            return '';
        }

        return mb_substr($text, 0, 500);
    }

    /**
     * @param  array<string,mixed>  $payload
     */
    private function deriveWebhookEventId(array $payload): ?string
    {
        $eventId = trim((string) (
            data_get($payload, 'event_id')
            ?: data_get($payload, 'id')
            ?: data_get($payload, 'webhook_id')
            ?: data_get($payload, 'event.id')
            ?: ''
        ));

        return $eventId !== '' ? mb_substr($eventId, 0, 180) : null;
    }

    /**
     * @param  array<string,mixed>  $payload
     */
    private function payloadHash(array $payload): string
    {
        $canonical = $this->canonicalizePayload($payload);

        return hash('sha256', (string) json_encode($canonical, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    }

    /**
     * @param  array<string,mixed>  $payload
     * @return array<string,mixed>
     */
    private function canonicalizePayload(array $payload): array
    {
        $normalized = $this->canonicalizeValue($payload);

        return is_array($normalized) ? $normalized : [];
    }

    private function canonicalizeValue(mixed $value): mixed
    {
        if (is_array($value)) {
            if (array_is_list($value)) {
                return array_map(fn ($item) => $this->canonicalizeValue($item), $value);
            }

            ksort($value);
            $normalized = [];
            foreach ($value as $key => $item) {
                $normalized[(string) $key] = $this->canonicalizeValue($item);
            }

            return $normalized;
        }

        if (is_float($value) && floor($value) === $value) {
            return (int) $value;
        }

        return $value;
    }

    /** The first of these that is a non-empty piece of text. */
    private function firstText(mixed ...$values): string
    {
        foreach ($values as $value) {
            if ((is_string($value) || is_numeric($value)) && trim((string) $value) !== '') {
                return trim((string) $value);
            }
        }

        return '';
    }

    /**
     * Why Didit declined, in v3: each module (id_verifications, liveness_checks, face_matches, …)
     * lists warnings; the first one's description, whether the modules sit at the top or under
     * "decision".
     *
     * @param  array<string, mixed>|null  $payload
     */
    private function firstDiditWarning(?array $payload): ?string
    {
        if (! is_array($payload)) {
            return null;
        }
        $modules = is_array($payload['decision'] ?? null) ? $payload['decision'] : $payload;
        foreach (['id_verifications', 'liveness_checks', 'face_matches', 'nfc_verifications', 'aml_screenings', 'database_validations', 'ip_analyses'] as $module) {
            foreach ((array) ($modules[$module] ?? []) as $result) {
                foreach ((array) (is_array($result) ? ($result['warnings'] ?? []) : []) as $warning) {
                    $text = is_array($warning)
                        ? ($warning['short_description'] ?? $warning['long_description'] ?? $warning['risk'] ?? null)
                        : $warning;
                    if (is_string($text) && trim($text) !== '') {
                        return trim($text);
                    }
                }
            }
        }

        return null;
    }
}
