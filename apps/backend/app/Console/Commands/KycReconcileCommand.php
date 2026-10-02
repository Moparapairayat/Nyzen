<?php

namespace App\Console\Commands;

use App\Models\KycSubmission;
use App\Services\DiditService;
use App\Support\KycReasonMapper;
use App\Support\KycStatusStateMachine;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class KycReconcileCommand extends Command
{
    protected $signature = 'kyc:reconcile {--limit=200 : Max submissions to sync} {--id= : Only this submission (from the admin panel)}';

    protected $description = 'Sync pending KYC submissions with provider status and decision.';

    public function handle(DiditService $diditService): int
    {
        $limit = max((int) $this->option('limit'), 1);
        $processed = 0;
        $updated = 0;

        $rows = KycSubmission::query()
            ->where('provider', 'didit')
            ->whereIn('status', ['session_created', 'in_review', 'escalated', 'pending'])
            ->whereNotNull('provider_session_id')
            ->when($this->option('id'), fn ($query, $id) => $query->whereKey((int) $id))
            ->orderBy('id')
            ->limit($limit)
            ->get();

        foreach ($rows as $submission) {
            $processed++;
            $sessionId = trim((string) $submission->provider_session_id);
            if ($sessionId === '') {
                continue;
            }

            $sessionPayload = null;
            $decisionPayload = null;

            try {
                $decisionPayload = $diditService->retrieveSessionDecision($sessionId);
            } catch (\Throwable $e) {
                Log::warning('KYC reconcile: decision fetch failed.', [
                    'kyc_submission_id' => $submission->id,
                    'session_id' => $sessionId,
                    'error' => $e->getMessage(),
                ]);
            }

            if (! is_array($decisionPayload)) {
                try {
                    $sessionPayload = $diditService->retrieveSession($sessionId);
                } catch (\Throwable $e) {
                    Log::warning('KYC reconcile: session fetch failed.', [
                        'kyc_submission_id' => $submission->id,
                        'session_id' => $sessionId,
                        'error' => $e->getMessage(),
                    ]);
                }
            }

            if (! is_array($sessionPayload) && ! is_array($decisionPayload)) {
                continue;
            }

            $rawStatus = trim((string) (
                data_get($decisionPayload, 'status')
                ?: data_get($sessionPayload, 'status')
                ?: data_get($sessionPayload, 'session.status')
                ?: ''
            ));
            $rawDecision = trim((string) (
                data_get($decisionPayload, 'decision')
                ?: data_get($decisionPayload, 'result')
                ?: data_get($sessionPayload, 'decision')
                ?: ''
            ));
            $rawReason = trim((string) (
                data_get($decisionPayload, 'reason')
                ?: data_get($decisionPayload, 'message')
                ?: data_get($sessionPayload, 'reason')
                ?: ''
            ));

            $current = KycStatusStateMachine::normalize((string) $submission->status);
            $candidate = KycStatusStateMachine::normalize($rawDecision !== '' ? $rawDecision : $rawStatus);
            $next = match ($candidate) {
                'approved' => 'approved',
                'rejected' => 'rejected',
                'expired' => 'expired',
                'session_created' => 'session_created',
                'in_review' => 'in_review',
                default => 'in_review',
            };

            if (! KycStatusStateMachine::canTransition($current, $next)) {
                $next = $current;
            }

            $reasonMap = KycReasonMapper::map($rawReason, $rawDecision, $rawStatus);
            $isRejected = $next === 'rejected';
            $changed = $next !== $current
                || $submission->provider_status !== $rawStatus
                || $submission->provider_decision !== $rawDecision;

            $submission->update([
                'status' => $next,
                'status_changed_at' => $changed ? now() : $submission->status_changed_at,
                'provider_status' => $rawStatus !== '' ? $rawStatus : $submission->provider_status,
                'provider_decision' => $rawDecision !== '' ? $rawDecision : $submission->provider_decision,
                'last_provider_sync_at' => now(),
                'reviewed_at' => KycStatusStateMachine::isTerminal($next) ? now() : null,
                'rejection_reason' => $isRejected
                    ? ($reasonMap['en'].($rawReason !== '' ? ' | Raw: '.$rawReason : ''))
                    : null,
                'rejection_reason_code' => $isRejected ? $reasonMap['code'] : null,
                'rejection_reason_i18n' => $isRejected
                    ? ['en' => $reasonMap['en'], 'bn' => $reasonMap['bn'], 'tips' => $reasonMap['tips']]
                    : null,
                'retention_expires_at' => KycStatusStateMachine::isTerminal($next)
                    ? now()->addDays(max((int) config('kyc.retention.pii_days', 90), 1))
                    : null,
            ]);

            if ($changed) {
                $updated++;
            }
        }

        $this->info("KYC reconcile completed. processed={$processed}, updated={$updated}");

        return self::SUCCESS;
    }
}
