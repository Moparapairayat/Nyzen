<?php

namespace App\Services;

use App\Models\RemittanceStatusLog;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class RemittanceLifecycleService
{
    public function __construct(
        private readonly UserNotificationService $notifications,
    ) {}

    /**
     * @return array{processed:int,pending_review:int,processing:int,delivered:int,skipped:int}
     */
    public function processDueRemittances(?Carbon $targetTime = null, int $limit = 250): array
    {
        $time = ($targetTime ?? now())->copy();
        $rows = Transaction::query()
            ->with('user')
            ->where('type', 'remittance')
            ->whereIn('status', ['pending_review', 'processing'])
            ->orderBy('id')
            ->limit(max($limit, 1))
            ->get();

        return $this->processRows($rows, $time);
    }

    /**
     * @return array{processed:int,pending_review:int,processing:int,delivered:int,skipped:int}
     */
    public function processDueRemittancesForUser(User $user, ?Carbon $targetTime = null): array
    {
        $time = ($targetTime ?? now())->copy();
        $rows = Transaction::query()
            ->with('user')
            ->where('user_id', $user->id)
            ->where('type', 'remittance')
            ->whereIn('status', ['pending_review', 'processing'])
            ->orderBy('id')
            ->get();

        return $this->processRows($rows, $time);
    }

    public function syncTransaction(Transaction $transaction, ?Carbon $targetTime = null): Transaction
    {
        $time = ($targetTime ?? now())->copy();
        $result = $this->processSingle($transaction, $time);

        return $result['transaction']->fresh();
    }

    public function manuallySetStatus(
        Transaction $transaction,
        string $status,
        ?string $note = null,
        string $actor = 'ops',
    ): Transaction {
        $normalized = strtolower(trim($status));
        $allowed = ['pending_review', 'partner_processing', 'processing', 'delivered', 'success', 'failed', 'returned'];
        if (! in_array($normalized, $allowed, true)) {
            throw ValidationException::withMessages([
                'status' => ['Unsupported remittance status update.'],
            ]);
        }

        return DB::transaction(function () use ($transaction, $normalized, $note, $actor): Transaction {
            $tx = Transaction::query()
                ->with('user')
                ->whereKey($transaction->id)
                ->lockForUpdate()
                ->firstOrFail();

            $time = now();
            if (in_array($normalized, ['partner_processing', 'processing'], true)) {
                $this->applyProcessingState($tx, $time, $note, $actor);
            } elseif (in_array($normalized, ['delivered', 'success'], true)) {
                $this->applyDeliveredState($tx, $time, $note, $actor);
            } elseif ($normalized === 'pending_review') {
                $this->applyPendingReviewState($tx, $time, $note, $actor);
            } elseif ($normalized === 'failed') {
                $this->applyFailedState($tx, $time, $note ?: 'The remittance could not be completed and needs manual follow-up.', $actor);
            } else {
                $this->applyReturnedState($tx, $time, $note ?: 'The payout was returned and requires follow-up.', $actor);
            }

            return $tx->fresh();
        });
    }

    /**
     * @param  iterable<int, Transaction>  $rows
     * @return array{processed:int,pending_review:int,processing:int,delivered:int,skipped:int}
     */
    private function processRows(iterable $rows, Carbon $time): array
    {
        $stats = [
            'processed' => 0,
            'pending_review' => 0,
            'processing' => 0,
            'delivered' => 0,
            'skipped' => 0,
        ];

        foreach ($rows as $row) {
            $stats['processed']++;
            $result = $this->processSingle($row, $time);
            if (! isset($stats[$result['bucket']])) {
                $stats['skipped']++;

                continue;
            }

            $stats[$result['bucket']]++;
        }

        return $stats;
    }

    /**
     * @return array{bucket:string,transaction:Transaction}
     */
    private function processSingle(Transaction $transaction, Carbon $time): array
    {
        if ($transaction->type !== 'remittance') {
            return ['bucket' => 'skipped', 'transaction' => $transaction];
        }

        $status = strtolower(trim((string) $transaction->status));
        if (in_array($status, ['success', 'failed', 'returned'], true)) {
            return ['bucket' => 'skipped', 'transaction' => $transaction];
        }

        return DB::transaction(function () use ($transaction, $time): array {
            $tx = Transaction::query()
                ->with('user')
                ->whereKey($transaction->id)
                ->lockForUpdate()
                ->firstOrFail();

            $schedule = $this->scheduleFor($tx);
            $processingAt = $schedule['partner_processing_at'];
            $deliveredAt = $schedule['delivered_at'];
            $currentStatus = strtolower(trim((string) $tx->status));

            if ($time->greaterThanOrEqualTo($deliveredAt)) {
                $this->applyDeliveredState($tx, $deliveredAt);

                return ['bucket' => 'delivered', 'transaction' => $tx];
            }

            if ($currentStatus === 'processing' || $time->greaterThanOrEqualTo($processingAt)) {
                $this->applyProcessingState($tx, $time->greaterThanOrEqualTo($processingAt) ? $processingAt : $time);

                return ['bucket' => 'processing', 'transaction' => $tx];
            }

            $this->applyPendingReviewState($tx, $schedule['compliance_review_at']);

            return ['bucket' => 'pending_review', 'transaction' => $tx];
        });
    }

    /**
     * @return array{
     *   submitted_at:Carbon,
     *   compliance_review_at:Carbon,
     *   partner_processing_at:Carbon,
     *   delivered_at:Carbon
     * }
     */
    private function scheduleFor(Transaction $transaction): array
    {
        $meta = is_array($transaction->meta) ? $transaction->meta : [];
        $raw = is_array($meta['manual_status_schedule'] ?? null) ? $meta['manual_status_schedule'] : [];

        $submittedAt = $this->parseDateTime(
            $raw['submitted_at'] ?? optional($transaction->created_at)->toIso8601String() ?? now()->toIso8601String(),
            $transaction->created_at ?? now(),
        );
        $reviewAt = $this->parseDateTime($raw['compliance_review_at'] ?? null, $submittedAt->copy()->addMinutes(3));
        $processingAt = $this->parseDateTime($raw['partner_processing_at'] ?? null, $submittedAt->copy()->addMinutes(15));
        $deliveryMinutes = $this->deliveryMinutesFor((string) data_get($meta, 'delivery_method'));
        $deliveredAt = $this->parseDateTime($raw['delivered_at'] ?? null, $submittedAt->copy()->addMinutes($deliveryMinutes));

        if ($reviewAt->greaterThan($processingAt)) {
            $processingAt = $reviewAt->copy()->addMinutes(5);
        }
        if ($processingAt->greaterThan($deliveredAt)) {
            $deliveredAt = $processingAt->copy()->addMinutes(15);
        }

        $meta['manual_status_schedule'] = [
            'submitted_at' => $submittedAt->toIso8601String(),
            'compliance_review_at' => $reviewAt->toIso8601String(),
            'partner_processing_at' => $processingAt->toIso8601String(),
            'delivered_at' => $deliveredAt->toIso8601String(),
        ];
        $transaction->forceFill(['meta' => $meta])->save();

        return [
            'submitted_at' => $submittedAt,
            'compliance_review_at' => $reviewAt,
            'partner_processing_at' => $processingAt,
            'delivered_at' => $deliveredAt,
        ];
    }

    private function applyPendingReviewState(
        Transaction $transaction,
        Carbon $reviewAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $submittedLog = $this->upsertLog(
            $transaction,
            'submitted',
            'Submitted',
            'Your remittance request was received and secured by NyZen.',
            'done',
            1,
            $transaction->created_at ? Carbon::parse($transaction->created_at) : now(),
            $actor,
        );
        $reviewLog = $this->upsertLog(
            $transaction,
            'compliance_review',
            'Compliance Review',
            $note ?: 'We verify recipient details and corridor compliance before release.',
            'active',
            2,
            $reviewAt,
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'partner_processing',
            'Partner Processing',
            'The payout partner prepares delivery using the selected payout method.',
            'todo',
            3,
            null,
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'delivered',
            'Delivered',
            (string) data_get($transaction->meta, 'settlement_eta', 'Expected after partner confirmation.'),
            'todo',
            4,
            null,
            $actor,
        );

        $this->persistTimeline($transaction, [$submittedLog, $reviewLog], 'pending_review', $actor);
    }

    private function applyProcessingState(
        Transaction $transaction,
        Carbon $processingAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $previousStatus = strtolower(trim((string) $transaction->status));
        $this->upsertLog(
            $transaction,
            'submitted',
            'Submitted',
            'Your remittance request was received and secured by NyZen.',
            'done',
            1,
            $transaction->created_at ? Carbon::parse($transaction->created_at) : now(),
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'compliance_review',
            'Compliance Review',
            'Recipient details and corridor compliance have been reviewed.',
            'done',
            2,
            $processingAt->copy()->subMinutes(5),
            $actor,
        );
        $partnerLog = $this->upsertLog(
            $transaction,
            'partner_processing',
            'Partner Processing',
            $note ?: 'The payout partner is preparing the selected delivery method.',
            'active',
            3,
            $processingAt,
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'delivered',
            'Delivered',
            (string) data_get($transaction->meta, 'settlement_eta', 'Expected after partner confirmation.'),
            'todo',
            4,
            null,
            $actor,
        );

        $this->persistTimeline($transaction, [$partnerLog], 'processing', $actor);

        if ($previousStatus !== 'processing') {
            $this->notifyStatusChange($transaction, 'processing');
        }
    }

    private function applyDeliveredState(
        Transaction $transaction,
        Carbon $deliveredAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $previousStatus = strtolower(trim((string) $transaction->status));
        $this->upsertLog(
            $transaction,
            'submitted',
            'Submitted',
            'Your remittance request was received and secured by NyZen.',
            'done',
            1,
            $transaction->created_at ? Carbon::parse($transaction->created_at) : now(),
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'compliance_review',
            'Compliance Review',
            'Recipient details and corridor compliance have been reviewed.',
            'done',
            2,
            $deliveredAt->copy()->subMinutes(15),
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'partner_processing',
            'Partner Processing',
            'The payout partner completed the selected payout route.',
            'done',
            3,
            $deliveredAt->copy()->subMinutes(5),
            $actor,
        );
        $deliveredLog = $this->upsertLog(
            $transaction,
            'delivered',
            'Delivered',
            $note ?: 'The remittance was marked as delivered successfully.',
            'done',
            4,
            $deliveredAt,
            $actor,
        );

        $this->persistTimeline($transaction, [$deliveredLog], 'success', $actor);

        if ($previousStatus !== 'success') {
            $this->notifyStatusChange($transaction, 'delivered');
        }
    }

    private function applyFailedState(
        Transaction $transaction,
        Carbon $failedAt,
        string $note,
        string $actor = 'ops',
    ): void {
        $previousStatus = strtolower(trim((string) $transaction->status));
        $this->upsertLog(
            $transaction,
            'submitted',
            'Submitted',
            'Your remittance request was received and secured by NyZen.',
            'done',
            1,
            $transaction->created_at ? Carbon::parse($transaction->created_at) : now(),
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'compliance_review',
            'Compliance Review',
            'Recipient details and corridor compliance were reviewed.',
            'done',
            2,
            $failedAt->copy()->subMinutes(10),
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'partner_processing',
            'Partner Processing',
            $note,
            'failed',
            3,
            $failedAt,
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'delivered',
            'Delivered',
            'Delivery was not completed.',
            'todo',
            4,
            null,
            $actor,
        );

        $this->persistTimeline($transaction, [], 'failed', $actor, $note);

        if ($previousStatus !== 'failed') {
            $this->notifyStatusChange($transaction, 'failed', $note);
        }
    }

    private function applyReturnedState(
        Transaction $transaction,
        Carbon $returnedAt,
        string $note,
        string $actor = 'ops',
    ): void {
        $previousStatus = strtolower(trim((string) $transaction->status));
        $this->upsertLog(
            $transaction,
            'submitted',
            'Submitted',
            'Your remittance request was received and secured by NyZen.',
            'done',
            1,
            $transaction->created_at ? Carbon::parse($transaction->created_at) : now(),
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'compliance_review',
            'Compliance Review',
            'Recipient details and corridor compliance were reviewed.',
            'done',
            2,
            $returnedAt->copy()->subMinutes(15),
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'partner_processing',
            'Partner Processing',
            'The payout partner attempted delivery.',
            'done',
            3,
            $returnedAt->copy()->subMinutes(5),
            $actor,
        );
        $this->upsertLog(
            $transaction,
            'delivered',
            'Returned',
            $note,
            'failed',
            4,
            $returnedAt,
            $actor,
        );

        $this->persistTimeline($transaction, [], 'returned', $actor, $note);

        if ($previousStatus !== 'returned') {
            $this->notifyStatusChange($transaction, 'returned', $note);
        }
    }

    private function upsertLog(
        Transaction $transaction,
        string $code,
        string $label,
        string $description,
        string $state,
        int $sortOrder,
        ?Carbon $happenedAt,
        string $actor,
    ): RemittanceStatusLog {
        $log = RemittanceStatusLog::query()->firstOrNew([
            'transaction_id' => $transaction->id,
            'code' => $code,
        ]);

        $log->fill([
            'label' => $label,
            'description' => $description,
            'state' => $state,
            'sort_order' => $sortOrder,
            'actor' => $actor,
            'happened_at' => $happenedAt,
            'meta' => [],
        ]);
        $log->save();

        return $log->fresh();
    }

    /**
     * @param  list<RemittanceStatusLog>  $touchedLogs
     */
    private function persistTimeline(
        Transaction $transaction,
        array $touchedLogs,
        string $status,
        string $actor,
        ?string $note = null,
    ): void {
        $logs = RemittanceStatusLog::query()
            ->where('transaction_id', $transaction->id)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        $timeline = $logs
            ->map(fn (RemittanceStatusLog $log): array => [
                'code' => (string) $log->code,
                'label' => (string) $log->label,
                'description' => $log->description,
                'state' => (string) $log->state,
                'at' => optional($log->happened_at)?->toIso8601String(),
                'actor' => $log->actor,
            ])
            ->values()
            ->all();

        $meta = is_array($transaction->meta) ? $transaction->meta : [];
        $meta['timeline'] = $timeline;
        $meta['last_status_code'] = $status;
        $meta['last_status_update_at'] = now()->toIso8601String();
        if ($note !== null && trim($note) !== '') {
            $meta['last_status_note'] = trim($note);
        }

        $transaction->forceFill([
            'status' => $status,
            'meta' => $meta,
        ])->save();
    }

    private function notifyStatusChange(Transaction $transaction, string $status, ?string $note = null): void
    {
        $user = $transaction->user;
        if (! $user instanceof User) {
            return;
        }

        $meta = is_array($transaction->meta) ? $transaction->meta : [];
        $country = (string) ($meta['corridor_country'] ?? $meta['country'] ?? 'the selected corridor');
        $amount = (float) ($meta['recipient_gets'] ?? $meta['payout_amount'] ?? $transaction->amount);
        $currency = strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency));

        if ($status === 'processing') {
            $this->notifications->notify(
                $user,
                'Remittance processing',
                sprintf('Your remittance of %.2f %s to %s is now with the payout partner for delivery.', $amount, $currency, $country),
                [
                    'category' => 'transactions',
                    'type' => 'remittance_processing',
                    'reference' => $transaction->tx_ref,
                    'amount' => $amount,
                    'currency' => $currency,
                    'status' => 'processing',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'remittance_processing',
                    'send_push' => true,
                ],
            );

            return;
        }

        if ($status === 'delivered') {
            $this->notifications->notify(
                $user,
                'Remittance delivered',
                sprintf('Your remittance of %.2f %s to %s has been marked as delivered.', $amount, $currency, $country),
                [
                    'category' => 'transactions',
                    'type' => 'remittance_delivered',
                    'reference' => $transaction->tx_ref,
                    'amount' => $amount,
                    'currency' => $currency,
                    'status' => 'delivered',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'remittance_delivered',
                    'send_push' => true,
                    'send_email' => true,
                    'email_subject' => 'NyZen remittance delivered',
                ],
            );

            return;
        }

        $title = $status === 'returned' ? 'Remittance returned' : 'Remittance requires attention';
        $message = $status === 'returned'
            ? sprintf('Your remittance to %s was returned. %s', $country, trim($note ?: 'NyZen support will follow up.'))
            : sprintf('Your remittance to %s could not be completed. %s', $country, trim($note ?: 'NyZen support will follow up.'));

        $this->notifications->notify(
            $user,
            $title,
            $message,
            [
                'category' => 'transactions',
                'type' => $status === 'returned' ? 'remittance_returned' : 'remittance_failed',
                'reference' => $transaction->tx_ref,
                'amount' => $amount,
                'currency' => $currency,
                'status' => $status,
            ],
            [
                'category' => 'transactions',
                'type' => $status === 'returned' ? 'remittance_returned' : 'remittance_failed',
                'send_push' => true,
                'send_email' => true,
                'email_subject' => $title,
            ],
        );
    }

    private function deliveryMinutesFor(string $deliveryMethod): int
    {
        return match (strtoupper(trim($deliveryMethod))) {
            'MOBILE_WALLET' => 30,
            'CASH_PICKUP' => 180,
            default => 90,
        };
    }

    private function parseDateTime(mixed $value, Carbon $fallback): Carbon
    {
        if (is_string($value) && trim($value) !== '') {
            try {
                return Carbon::parse($value);
            } catch (\Throwable) {
                // Use fallback below.
            }
        }

        return $fallback->copy();
    }
}
