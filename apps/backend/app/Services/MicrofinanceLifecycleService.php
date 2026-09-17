<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class MicrofinanceLifecycleService
{
    public function __construct(
        private readonly UserNotificationService $notifications,
    ) {}

    /**
     * @return array{processed:int,pending_review:int,processing:int,completed:int,skipped:int}
     */
    public function processDuePayments(?Carbon $targetTime = null, int $limit = 250): array
    {
        $time = ($targetTime ?? now())->copy();
        $rows = Transaction::query()
            ->with('user')
            ->where('type', 'microfinance')
            ->whereIn('status', ['pending_review', 'processing'])
            ->orderBy('id')
            ->limit(max($limit, 1))
            ->get();

        return $this->processRows($rows, $time);
    }

    /**
     * @return array{processed:int,pending_review:int,processing:int,completed:int,skipped:int}
     */
    public function processDuePaymentsForUser(User $user, ?Carbon $targetTime = null): array
    {
        $time = ($targetTime ?? now())->copy();
        $rows = Transaction::query()
            ->with('user')
            ->where('user_id', $user->id)
            ->where('type', 'microfinance')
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
        $allowed = ['pending_review', 'processing', 'completed', 'success', 'failed'];
        if (! in_array($normalized, $allowed, true)) {
            throw ValidationException::withMessages([
                'status' => ['Unsupported microfinance status update.'],
            ]);
        }

        return DB::transaction(function () use ($transaction, $normalized, $note, $actor): Transaction {
            $tx = Transaction::query()
                ->with('user')
                ->whereKey($transaction->id)
                ->lockForUpdate()
                ->firstOrFail();

            $time = now();
            if ($normalized === 'pending_review') {
                $this->applyPendingReviewState($tx, $time, $note, $actor);
            } elseif ($normalized === 'processing') {
                $this->applyProcessingState($tx, $time, $note, $actor);
            } elseif (in_array($normalized, ['completed', 'success'], true)) {
                $this->applyCompletedState($tx, $time, $note, $actor);
            } else {
                $this->applyFailedState($tx, $time, $note ?: 'The institution could not complete this member payment request.', $actor);
            }

            return $tx->fresh();
        });
    }

    /**
     * @param  iterable<int, Transaction>  $rows
     * @return array{processed:int,pending_review:int,processing:int,completed:int,skipped:int}
     */
    private function processRows(iterable $rows, Carbon $time): array
    {
        $stats = [
            'processed' => 0,
            'pending_review' => 0,
            'processing' => 0,
            'completed' => 0,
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
        if ($transaction->type !== 'microfinance') {
            return ['bucket' => 'skipped', 'transaction' => $transaction];
        }

        $status = strtolower(trim((string) $transaction->status));
        if (in_array($status, ['success', 'failed'], true)) {
            return ['bucket' => 'skipped', 'transaction' => $transaction];
        }

        return DB::transaction(function () use ($transaction, $time): array {
            $tx = Transaction::query()
                ->with('user')
                ->whereKey($transaction->id)
                ->lockForUpdate()
                ->firstOrFail();

            $schedule = $this->scheduleFor($tx);
            $processingAt = $schedule['branch_processing_at'];
            $completedAt = $schedule['completed_at'];
            $currentStatus = strtolower(trim((string) $tx->status));

            if ($time->greaterThanOrEqualTo($completedAt)) {
                $this->applyCompletedState($tx, $completedAt);

                return ['bucket' => 'completed', 'transaction' => $tx];
            }

            if ($currentStatus === 'processing' || $time->greaterThanOrEqualTo($processingAt)) {
                $this->applyProcessingState($tx, $time->greaterThanOrEqualTo($processingAt) ? $processingAt : $time);

                return ['bucket' => 'processing', 'transaction' => $tx];
            }

            $this->applyPendingReviewState($tx, $schedule['member_validation_at']);

            return ['bucket' => 'pending_review', 'transaction' => $tx];
        });
    }

    /**
     * @return array{
     *   submitted_at:Carbon,
     *   member_validation_at:Carbon,
     *   branch_processing_at:Carbon,
     *   completed_at:Carbon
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
        $validationAt = $this->parseDateTime($raw['member_validation_at'] ?? null, $submittedAt->copy()->addMinutes(2));
        $processingAt = $this->parseDateTime($raw['branch_processing_at'] ?? null, $submittedAt->copy()->addMinutes(15));
        $completedAt = $this->parseDateTime($raw['completed_at'] ?? null, $submittedAt->copy()->addMinutes($this->completionMinutesFor($transaction)));

        if ($validationAt->greaterThan($processingAt)) {
            $processingAt = $validationAt->copy()->addMinutes(5);
        }
        if ($processingAt->greaterThan($completedAt)) {
            $completedAt = $processingAt->copy()->addMinutes(20);
        }

        $meta['manual_status_schedule'] = [
            'submitted_at' => $submittedAt->toIso8601String(),
            'member_validation_at' => $validationAt->toIso8601String(),
            'branch_processing_at' => $processingAt->toIso8601String(),
            'completed_at' => $completedAt->toIso8601String(),
        ];
        $transaction->forceFill(['meta' => $meta])->save();

        return [
            'submitted_at' => $submittedAt,
            'member_validation_at' => $validationAt,
            'branch_processing_at' => $processingAt,
            'completed_at' => $completedAt,
        ];
    }

    private function applyPendingReviewState(
        Transaction $transaction,
        Carbon $validationAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your microfinance payment request was submitted successfully.',
                'at' => optional($transaction->created_at)?->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'member_validation',
                'label' => 'Member Validation',
                'description' => $note ?: 'NyZen is validating the member profile and repayment reference.',
                'at' => $validationAt->toIso8601String(),
                'state' => 'active',
            ],
            [
                'code' => 'branch_processing',
                'label' => 'Branch Processing',
                'description' => 'The selected microfinance institution will process the request through its branch operations team.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The microfinance institution confirms the payment as settled.',
                'at' => null,
                'state' => 'todo',
            ],
        ];

        $this->persistState($transaction, 'pending_review', $timeline, $actor, $note ?: 'Awaiting member validation.');
    }

    private function applyProcessingState(
        Transaction $transaction,
        Carbon $processingAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $previousStatus = strtolower(trim((string) $transaction->status));
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your microfinance payment request was submitted successfully.',
                'at' => optional($transaction->created_at)?->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'member_validation',
                'label' => 'Member Validation',
                'description' => 'The member profile and repayment reference were validated.',
                'at' => $processingAt->copy()->subMinutes(5)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'branch_processing',
                'label' => 'Branch Processing',
                'description' => $note ?: 'The selected branch is processing the payment request.',
                'at' => $processingAt->toIso8601String(),
                'state' => 'active',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The microfinance institution confirms the payment as settled.',
                'at' => null,
                'state' => 'todo',
            ],
        ];

        $this->persistState($transaction, 'processing', $timeline, $actor, $note ?: 'Processing at branch level.');

        if ($previousStatus !== 'processing') {
            $this->notifyStatusChange($transaction, 'processing');
        }
    }

    private function applyCompletedState(
        Transaction $transaction,
        Carbon $completedAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $previousStatus = strtolower(trim((string) $transaction->status));
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your microfinance payment request was submitted successfully.',
                'at' => optional($transaction->created_at)?->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'member_validation',
                'label' => 'Member Validation',
                'description' => 'The member profile and repayment reference were validated.',
                'at' => $completedAt->copy()->subMinutes(20)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'branch_processing',
                'label' => 'Branch Processing',
                'description' => 'The branch operations team processed the payment request.',
                'at' => $completedAt->copy()->subMinutes(8)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => $note ?: 'The microfinance institution marked the payment as settled.',
                'at' => $completedAt->toIso8601String(),
                'state' => 'done',
            ],
        ];

        $this->persistState($transaction, 'success', $timeline, $actor, $note ?: 'Payment settled successfully.');

        if ($previousStatus !== 'success') {
            $this->notifyStatusChange($transaction, 'completed');
        }
    }

    private function applyFailedState(
        Transaction $transaction,
        Carbon $failedAt,
        string $note,
        string $actor = 'ops',
    ): void {
        $previousStatus = strtolower(trim((string) $transaction->status));
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your microfinance payment request was submitted successfully.',
                'at' => optional($transaction->created_at)?->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'member_validation',
                'label' => 'Member Validation',
                'description' => 'The member profile and repayment reference were reviewed.',
                'at' => $failedAt->copy()->subMinutes(10)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'branch_processing',
                'label' => 'Branch Processing',
                'description' => $note,
                'at' => $failedAt->toIso8601String(),
                'state' => 'failed',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'Settlement could not be completed.',
                'at' => null,
                'state' => 'todo',
            ],
        ];

        $this->persistState($transaction, 'failed', $timeline, $actor, $note);

        if ($previousStatus !== 'failed') {
            $this->notifyStatusChange($transaction, 'failed', $note);
        }
    }

    /**
     * @param  list<array<string, mixed>>  $timeline
     */
    private function persistState(
        Transaction $transaction,
        string $status,
        array $timeline,
        string $actor,
        ?string $note = null,
    ): void {
        $meta = is_array($transaction->meta) ? $transaction->meta : [];
        $meta['timeline'] = $timeline;
        $meta['last_status_code'] = $status;
        $meta['last_status_update_at'] = now()->toIso8601String();
        $meta['last_status_actor'] = $actor;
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
        $provider = (string) ($meta['provider_name'] ?? $meta['provider'] ?? 'the institution');
        $amount = (float) ($meta['payout_amount'] ?? $transaction->amount);
        $currency = strtoupper((string) ($meta['payout_currency'] ?? $transaction->currency));
        $paymentType = (string) ($meta['payment_type'] ?? 'microfinance payment');

        if ($status === 'processing') {
            $this->notifications->notify(
                $user,
                'Microfinance payment processing',
                sprintf('Your %s of %.2f %s is now being processed by %s.', $paymentType, $amount, $currency, $provider),
                [
                    'category' => 'transactions',
                    'type' => 'microfinance_processing',
                    'reference' => $transaction->tx_ref,
                    'amount' => $amount,
                    'currency' => $currency,
                    'status' => 'processing',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'microfinance_processing',
                    'send_push' => true,
                ],
            );

            return;
        }

        if ($status === 'completed') {
            $this->notifications->notify(
                $user,
                'Microfinance payment completed',
                sprintf('Your %s of %.2f %s was completed successfully by %s.', $paymentType, $amount, $currency, $provider),
                [
                    'category' => 'transactions',
                    'type' => 'microfinance_completed',
                    'reference' => $transaction->tx_ref,
                    'amount' => $amount,
                    'currency' => $currency,
                    'status' => 'success',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'microfinance_completed',
                    'send_push' => true,
                    'send_email' => true,
                    'email_subject' => 'NyZen microfinance payment completed',
                ],
            );

            return;
        }

        $this->notifications->notify(
            $user,
            'Microfinance payment requires attention',
            sprintf('Your %s request with %s could not be completed. %s', $paymentType, $provider, trim($note ?: 'NyZen support will follow up.')),
            [
                'category' => 'transactions',
                'type' => 'microfinance_failed',
                'reference' => $transaction->tx_ref,
                'amount' => $amount,
                'currency' => $currency,
                'status' => 'failed',
            ],
            [
                'category' => 'transactions',
                'type' => 'microfinance_failed',
                'send_push' => true,
                'send_email' => true,
                'email_subject' => 'NyZen microfinance payment update',
            ],
        );
    }

    private function completionMinutesFor(Transaction $transaction): int
    {
        $eta = strtolower((string) data_get($transaction->meta, 'settlement_eta', ''));
        if (str_contains($eta, '60')) {
            return 60;
        }
        if (str_contains($eta, '90')) {
            return 90;
        }

        return 45;
    }

    private function parseDateTime(mixed $value, Carbon $fallback): Carbon
    {
        if (is_string($value) && trim($value) !== '') {
            try {
                return Carbon::parse($value);
            } catch (\Throwable) {
            }
        }

        return $fallback->copy();
    }
}
