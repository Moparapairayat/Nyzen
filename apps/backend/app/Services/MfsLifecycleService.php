<?php

namespace App\Services;

use App\Models\MfsTransfer;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class MfsLifecycleService
{
    public function __construct(
        private readonly UserNotificationService $notifications,
        private readonly WalletFlowService $walletFlow,
        private readonly TransactionDomainSyncService $domainSync,
    ) {}

    /**
     * @return array{processed:int,pending_review:int,processing:int,completed:int,failed:int,skipped:int}
     */
    public function processDueTransfers(?Carbon $targetTime = null, int $limit = 250): array
    {
        $time = ($targetTime ?? now())->copy();
        $rows = MfsTransfer::query()
            ->with(['user', 'transaction'])
            ->whereIn('status', ['pending_review', 'processing'])
            ->orderBy('id')
            ->limit(max($limit, 1))
            ->get();

        return $this->processRows($rows, $time);
    }

    /**
     * @return array{processed:int,pending_review:int,processing:int,completed:int,failed:int,skipped:int}
     */
    public function processDueTransfersForUser(User $user, ?Carbon $targetTime = null): array
    {
        $time = ($targetTime ?? now())->copy();
        $rows = MfsTransfer::query()
            ->with(['user', 'transaction'])
            ->where('user_id', $user->id)
            ->whereIn('status', ['pending_review', 'processing'])
            ->orderBy('id')
            ->get();

        return $this->processRows($rows, $time);
    }

    public function syncTransaction(Transaction|MfsTransfer $transaction, ?Carbon $targetTime = null): Transaction
    {
        $time = ($targetTime ?? now())->copy();
        $result = $this->processSingle($transaction, $time);

        return $result['transfer']->transaction()->firstOrFail()->fresh();
    }

    public function manuallySetStatus(
        Transaction|MfsTransfer $transaction,
        string $status,
        ?string $note = null,
        string $actor = 'ops',
    ): Transaction {
        $normalized = strtolower(trim($status));
        $allowed = ['pending_review', 'processing', 'completed', 'success', 'failed'];
        if (! in_array($normalized, $allowed, true)) {
            throw ValidationException::withMessages([
                'status' => ['Unsupported MFS status update.'],
            ]);
        }

        return DB::transaction(function () use ($transaction, $normalized, $note, $actor): Transaction {
            $transfer = $this->resolveTransferForUpdate($transaction);
            $time = now();

            if ($normalized === 'pending_review') {
                $this->applyPendingReviewState($transfer, $time, $note, $actor);
            } elseif ($normalized === 'processing') {
                $this->applyProcessingState($transfer, $time, $note, $actor);
            } elseif (in_array($normalized, ['completed', 'success'], true)) {
                $this->applyCompletedState($transfer, $time, $note, $actor);
            } else {
                $this->applyFailedState(
                    $transfer,
                    $time,
                    $note ?: 'The selected mobile wallet provider could not complete this transfer.',
                    $actor,
                );
            }

            return $transfer->transaction()->firstOrFail()->fresh();
        });
    }

    /**
     * The sender stops a transfer that is still being checked: it has not left NyZen, so the
     * whole amount, fee included, goes back to the balance. Once it is with the wallet provider
     * it can no longer be stopped.
     */
    public function cancelByUser(Transaction $transaction): Transaction
    {
        // Bring the status up to date first, so a transfer already released cannot be stopped.
        $this->processSingle($transaction, now());

        return DB::transaction(function () use ($transaction): Transaction {
            $transfer = $this->resolveTransferForUpdate($transaction);
            $status = strtolower(trim((string) $transfer->status));
            if (! in_array($status, ['pending', 'pending_review'], true)) {
                throw ValidationException::withMessages([
                    'transfer' => ['This transfer is already on its way and can no longer be cancelled.'],
                ]);
            }

            $this->applyFailedState($transfer, now(), 'You cancelled this transfer.', 'user', 'cancelled');

            return $transfer->transaction()->firstOrFail()->fresh();
        });
    }

    /**
     * @param  iterable<int, MfsTransfer>  $rows
     * @return array{processed:int,pending_review:int,processing:int,completed:int,failed:int,skipped:int}
     */
    private function processRows(iterable $rows, Carbon $time): array
    {
        $stats = [
            'processed' => 0,
            'pending_review' => 0,
            'processing' => 0,
            'completed' => 0,
            'failed' => 0,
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
     * @return array{bucket:string,transfer:MfsTransfer}
     */
    private function processSingle(Transaction|MfsTransfer $transaction, Carbon $time): array
    {
        $transfer = $this->resolveTransfer($transaction);
        if (! $transfer instanceof MfsTransfer) {
            return [
                'bucket' => 'skipped',
                'transfer' => MfsTransfer::make(),
            ];
        }

        $status = strtolower(trim((string) $transfer->status));
        if (in_array($status, ['success', 'completed', 'failed', 'cancelled'], true)) {
            return ['bucket' => 'skipped', 'transfer' => $transfer];
        }

        return DB::transaction(function () use ($transfer, $time): array {
            $freshTransfer = $this->resolveTransferForUpdate($transfer);
            $schedule = $this->scheduleFor($freshTransfer);
            $processingAt = $schedule['provider_processing_at'];
            $completedAt = $schedule['completed_at'];
            $currentStatus = strtolower(trim((string) $freshTransfer->status));

            if ($time->greaterThanOrEqualTo($completedAt)) {
                $this->applyCompletedState($freshTransfer, $completedAt);

                return ['bucket' => 'completed', 'transfer' => $freshTransfer];
            }

            if ($currentStatus === 'processing' || $time->greaterThanOrEqualTo($processingAt)) {
                $this->applyProcessingState($freshTransfer, $time->greaterThanOrEqualTo($processingAt) ? $processingAt : $time);

                return ['bucket' => 'processing', 'transfer' => $freshTransfer];
            }

            $this->applyPendingReviewState($freshTransfer, $schedule['validation_at']);

            return ['bucket' => 'pending_review', 'transfer' => $freshTransfer];
        });
    }

    /**
     * @return array{submitted_at:Carbon,validation_at:Carbon,provider_processing_at:Carbon,completed_at:Carbon}
     */
    private function scheduleFor(MfsTransfer $transfer): array
    {
        $meta = is_array($transfer->meta) ? $transfer->meta : [];
        $raw = is_array($meta['manual_status_schedule'] ?? null) ? $meta['manual_status_schedule'] : [];

        $transaction = $transfer->transaction()->first();
        $submittedFallback = $transaction?->created_at ?? now();
        $submittedAt = $this->parseDateTime(
            $raw['submitted_at'] ?? optional($submittedFallback)->toIso8601String() ?? now()->toIso8601String(),
            $submittedFallback,
        );
        $validationAt = $this->parseDateTime($raw['validation_at'] ?? null, $submittedAt->copy()->addMinutes(1));
        $processingAt = $this->parseDateTime($raw['provider_processing_at'] ?? null, $submittedAt->copy()->addMinutes(3));
        $completedAt = $this->parseDateTime($raw['completed_at'] ?? null, $submittedAt->copy()->addMinutes($this->completionMinutesFor($transfer)));

        if ($validationAt->greaterThan($processingAt)) {
            $processingAt = $validationAt->copy()->addMinutes(2);
        }
        if ($processingAt->greaterThan($completedAt)) {
            $completedAt = $processingAt->copy()->addMinutes(6);
        }

        $meta['manual_status_schedule'] = [
            'submitted_at' => $submittedAt->toIso8601String(),
            'validation_at' => $validationAt->toIso8601String(),
            'provider_processing_at' => $processingAt->toIso8601String(),
            'completed_at' => $completedAt->toIso8601String(),
        ];

        $transfer->forceFill(['meta' => $meta])->save();
        $this->syncTransactionMirror($transfer);

        return [
            'submitted_at' => $submittedAt,
            'validation_at' => $validationAt,
            'provider_processing_at' => $processingAt,
            'completed_at' => $completedAt,
        ];
    }

    private function completionMinutesFor(MfsTransfer $transfer): int
    {
        $meta = is_array($transfer->meta) ? $transfer->meta : [];
        $serviceType = strtolower(trim((string) ($meta['service_type'] ?? 'send')));

        return match ($serviceType) {
            'cash out', 'cash_out' => 18,
            'cash in', 'cash_in' => 10,
            default => 8,
        };
    }

    private function applyPendingReviewState(
        MfsTransfer $transfer,
        Carbon $validationAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $transaction = $transfer->transaction()->first();
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your MFS request was submitted successfully.',
                'at' => optional($transaction?->created_at)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'validation',
                'label' => 'Recipient Validation',
                'description' => $note ?: 'NyZen is validating the mobile wallet number and provider details.',
                'at' => $validationAt->toIso8601String(),
                'state' => 'active',
            ],
            [
                'code' => 'processing',
                'label' => 'Wallet Processing',
                'description' => 'The selected mobile wallet provider will process the transfer request.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The mobile wallet transfer is marked as settled.',
                'at' => null,
                'state' => 'todo',
            ],
        ];

        $this->persistState($transfer, 'pending_review', $timeline, $actor, $note ?: 'Awaiting recipient validation.');
    }

    private function applyProcessingState(
        MfsTransfer $transfer,
        Carbon $processingAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $previousStatus = strtolower(trim((string) $transfer->status));
        $transaction = $transfer->transaction()->first();
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your MFS request was submitted successfully.',
                'at' => optional($transaction?->created_at)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'validation',
                'label' => 'Recipient Validation',
                'description' => 'The recipient wallet details were validated.',
                'at' => $processingAt->copy()->subMinutes(1)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'processing',
                'label' => 'Wallet Processing',
                'description' => $note ?: 'The selected mobile wallet provider is processing this request.',
                'at' => $processingAt->toIso8601String(),
                'state' => 'active',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The mobile wallet transfer is marked as settled.',
                'at' => null,
                'state' => 'todo',
            ],
        ];

        $this->persistState($transfer, 'processing', $timeline, $actor, $note ?: 'Processing with wallet operations.');

        if ($previousStatus !== 'processing') {
            $this->notifyStatusChange($transfer, 'processing');
        }
    }

    private function applyCompletedState(
        MfsTransfer $transfer,
        Carbon $completedAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $previousStatus = strtolower(trim((string) $transfer->status));
        $transaction = $transfer->transaction()->first();
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your MFS request was submitted successfully.',
                'at' => optional($transaction?->created_at)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'validation',
                'label' => 'Recipient Validation',
                'description' => 'The recipient wallet details were validated.',
                'at' => $completedAt->copy()->subMinutes(4)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'processing',
                'label' => 'Wallet Processing',
                'description' => 'The transfer was processed by the wallet operations channel.',
                'at' => $completedAt->copy()->subMinutes(2)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => $note ?: 'The MFS transfer was completed successfully.',
                'at' => $completedAt->toIso8601String(),
                'state' => 'done',
            ],
        ];

        $this->persistState($transfer, 'success', $timeline, $actor, $note ?: 'Transfer settled successfully.');

        if ($previousStatus !== 'success') {
            $this->notifyStatusChange($transfer, 'completed');
        }
    }

    private function applyFailedState(
        MfsTransfer $transfer,
        Carbon $failedAt,
        string $note,
        string $actor = 'ops',
        string $finalStatus = 'failed',
    ): void {
        $previousStatus = strtolower(trim((string) $transfer->status));
        $meta = is_array($transfer->meta) ? $transfer->meta : [];
        $cancelled = $finalStatus === 'cancelled';

        if (empty($meta['reversal_transaction_ref'])) {
            $user = $transfer->user()->first();
            $wallet = $transfer->wallet()->first();
            $transaction = $transfer->transaction()->first();
            if ($user instanceof User && $wallet && $transaction) {
                $refundAmount = (float) ($transfer->source_total_debit ?: abs((float) $transaction->net_amount));
                $feeReturned = min((float) ($transfer->source_fee ?: $transaction->fee), $refundAmount);
                $refund = $this->walletFlow->record(
                    $user,
                    $wallet,
                    'mfs_refund',
                    'credit',
                    $refundAmount,
                    $feeReturned,
                    $refundAmount,
                    'MFS transfer refund for '.$transaction->tx_ref,
                    [
                        'reversal_for' => $transaction->tx_ref,
                        'gateway' => 'mfs_manual',
                        'counterparty' => [
                            'type' => 'SYSTEM',
                            'name' => 'NyZen MFS Reversal',
                        ],
                    ],
                    'success',
                    idempotencyKey: 'refund:'.$transaction->getAttribute('tx_ref'),
                );
                $meta['reversal_transaction_ref'] = $refund->tx_ref;
                $meta['refunded_at'] = $failedAt->toIso8601String();
            }
        }

        $transaction = $transfer->transaction()->first();
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your MFS request was submitted successfully.',
                'at' => optional($transaction?->created_at)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'validation',
                'label' => 'Recipient Validation',
                'description' => 'The recipient wallet details were reviewed.',
                'at' => $failedAt->copy()->subMinutes(3)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => $cancelled ? 'cancelled' : 'processing',
                'label' => $cancelled ? 'Cancelled' : 'Wallet Processing',
                'description' => $note,
                'at' => $failedAt->toIso8601String(),
                'state' => 'failed',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => $cancelled
                    ? 'The transfer was stopped and the full amount returned to your balance.'
                    : 'The MFS transfer could not be completed.',
                'at' => null,
                'state' => 'todo',
            ],
        ];

        $this->persistState($transfer, $finalStatus, $timeline, $actor, $note, $meta);

        if ($previousStatus !== $finalStatus && ! $cancelled) {
            $this->notifyStatusChange($transfer, 'failed', $note);
        }
    }

    /**
     * @param  list<array<string, mixed>>  $timeline
     * @param  array<string, mixed>|null  $metaOverride
     */
    private function persistState(
        MfsTransfer $transfer,
        string $status,
        array $timeline,
        string $actor,
        ?string $note = null,
        ?array $metaOverride = null,
    ): void {
        $meta = $metaOverride ?? (is_array($transfer->meta) ? $transfer->meta : []);
        $meta['timeline'] = $timeline;
        $meta['last_status_code'] = $status;
        $meta['last_status_update_at'] = now()->toIso8601String();
        $meta['last_status_actor'] = $actor;
        if ($note !== null && trim($note) !== '') {
            $meta['last_status_note'] = trim($note);
        }

        $transfer->forceFill([
            'status' => $status,
            'timeline' => $timeline,
            'meta' => $meta,
        ])->save();

        $this->syncTransactionMirror($transfer);
    }

    private function notifyStatusChange(MfsTransfer $transfer, string $status, ?string $note = null): void
    {
        $user = $transfer->user()->first();
        $transaction = $transfer->transaction()->first();
        if (! $user instanceof User || ! $transaction instanceof Transaction) {
            return;
        }

        $meta = is_array($transfer->meta) ? $transfer->meta : [];
        $provider = (string) ($transfer->provider ?? $meta['provider_name'] ?? $meta['provider'] ?? 'the selected wallet');
        $amount = (float) ($transfer->payout_amount ?: $transaction->amount);
        $currency = strtoupper((string) ($transfer->payout_currency ?: $transaction->currency));
        $serviceType = (string) ($meta['service_type_label'] ?? $meta['service_type'] ?? 'MFS transfer');

        if ($status === 'processing') {
            $this->notifications->notify(
                $user,
                'MFS transfer processing',
                sprintf('Your %s of %.2f %s is now being processed through %s.', $serviceType, $amount, $currency, $provider),
                [
                    'category' => 'transactions',
                    'type' => 'mfs_processing',
                    'reference' => $transaction->tx_ref,
                    'status' => 'processing',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'mfs_processing',
                ],
            );

            return;
        }

        if ($status === 'completed') {
            $this->notifications->notify(
                $user,
                'MFS transfer completed',
                sprintf('Your %s of %.2f %s was completed successfully through %s.', $serviceType, $amount, $currency, $provider),
                [
                    'category' => 'transactions',
                    'type' => 'mfs_completed',
                    'reference' => $transaction->tx_ref,
                    'status' => 'success',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'mfs_completed',
                ],
            );

            return;
        }

        if ($status === 'failed') {
            $this->notifications->notify(
                $user,
                'MFS transfer failed',
                sprintf(
                    'Your %s of %.2f %s could not be completed.%s',
                    $serviceType,
                    $amount,
                    $currency,
                    $note ? ' '.trim($note) : '',
                ),
                [
                    'category' => 'transactions',
                    'type' => 'mfs_failed',
                    'reference' => $transaction->tx_ref,
                    'status' => 'failed',
                ],
                [
                    'category' => 'transactions',
                    'type' => 'mfs_failed',
                    'email_subject' => 'MFS transfer failed',
                ],
            );
        }
    }

    private function syncTransactionMirror(MfsTransfer $transfer): void
    {
        $transaction = $transfer->transaction()->first();
        if (! $transaction instanceof Transaction) {
            return;
        }

        $meta = is_array($transfer->meta) ? $transfer->meta : [];
        if (is_array($transfer->timeline) && $transfer->timeline !== []) {
            $meta['timeline'] = $transfer->timeline;
        }
        if ($transfer->provider_reference) {
            $meta['provider_reference'] = $transfer->provider_reference;
        }

        $transaction->forceFill([
            'status' => $transfer->status,
            'meta' => $meta,
        ])->save();
    }

    private function resolveTransfer(Transaction|MfsTransfer $input): ?MfsTransfer
    {
        if ($input instanceof MfsTransfer) {
            return $input->loadMissing(['user', 'transaction']);
        }

        if ($input->type !== 'mfs') {
            return null;
        }

        $transfer = MfsTransfer::query()
            ->with(['user', 'transaction'])
            ->where('transaction_id', $input->id)
            ->first();

        if ($transfer instanceof MfsTransfer) {
            return $transfer;
        }

        $this->domainSync->sync($input);

        return MfsTransfer::query()
            ->with(['user', 'transaction'])
            ->where('transaction_id', $input->id)
            ->first();
    }

    private function resolveTransferForUpdate(Transaction|MfsTransfer $input): MfsTransfer
    {
        if ($input instanceof MfsTransfer) {
            return MfsTransfer::query()
                ->with(['user', 'transaction'])
                ->whereKey($input->id)
                ->lockForUpdate()
                ->firstOrFail();
        }

        $transaction = Transaction::query()
            ->whereKey($input->id)
            ->lockForUpdate()
            ->firstOrFail();

        $transfer = MfsTransfer::query()
            ->with(['user', 'transaction'])
            ->where('transaction_id', $transaction->id)
            ->lockForUpdate()
            ->first();

        if ($transfer instanceof MfsTransfer) {
            return $transfer;
        }

        $this->domainSync->sync($transaction);

        return MfsTransfer::query()
            ->with(['user', 'transaction'])
            ->where('transaction_id', $transaction->id)
            ->lockForUpdate()
            ->firstOrFail();
    }

    private function parseDateTime(?string $value, Carbon $fallback): Carbon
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
