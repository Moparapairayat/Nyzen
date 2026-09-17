<?php

namespace App\Console\Commands;

use App\Models\KycAccessLog;
use App\Models\KycSubmission;
use App\Models\KycWebhookEvent;
use Illuminate\Console\Command;

class KycPruneCommand extends Command
{
    protected $signature = 'kyc:prune {--dry-run : Preview only, do not delete/update}';

    protected $description = 'Prune expired KYC PII data and old KYC logs.';

    public function handle(): int
    {
        $dryRun = (bool) $this->option('dry-run');
        $now = now();

        $piiDays = max((int) config('kyc.retention.pii_days', 90), 1);
        $accessDays = max((int) config('kyc.retention.access_log_days', 120), 1);
        $webhookDays = max((int) config('kyc.retention.webhook_log_days', 120), 1);

        $eligibleIds = KycSubmission::query()
            ->whereNull('pii_redacted_at')
            ->whereIn('status', ['approved', 'rejected', 'expired'])
            ->where(function ($query) use ($now, $piiDays): void {
                $query->whereNotNull('retention_expires_at')
                    ->where('retention_expires_at', '<=', $now)
                    ->orWhere(function ($nested) use ($now, $piiDays): void {
                        $nested->whereNull('retention_expires_at')
                            ->whereNotNull('reviewed_at')
                            ->where('reviewed_at', '<=', $now->copy()->subDays($piiDays));
                    });
            })
            ->pluck('id')
            ->all();

        $redacted = 0;
        if ($eligibleIds !== [] && ! $dryRun) {
            $redacted = KycSubmission::query()
                ->whereIn('id', $eligibleIds)
                ->update([
                    'provider_session_token' => null,
                    'provider_payload_encrypted' => null,
                    'provider_payload' => null,
                    'document_number' => null,
                    'front_image_path' => null,
                    'back_image_path' => null,
                    'selfie_path' => null,
                    'pii_redacted_at' => now(),
                ]);
        }

        $accessCutoff = now()->subDays($accessDays);
        $webhookCutoff = now()->subDays($webhookDays);

        $accessCount = KycAccessLog::query()->where('created_at', '<=', $accessCutoff)->count();
        $webhookCount = KycWebhookEvent::query()->where('created_at', '<=', $webhookCutoff)->count();

        if (! $dryRun) {
            KycAccessLog::query()->where('created_at', '<=', $accessCutoff)->delete();
            KycWebhookEvent::query()->where('created_at', '<=', $webhookCutoff)->delete();
        }

        $this->info('KYC prune completed.');
        $this->line('Dry run: '.($dryRun ? 'yes' : 'no'));
        $this->line('Eligible PII redactions: '.count($eligibleIds));
        $this->line('Applied PII redactions: '.$redacted);
        $this->line('Old access logs: '.$accessCount);
        $this->line('Old webhook logs: '.$webhookCount);

        return self::SUCCESS;
    }
}
