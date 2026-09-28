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
     * Wallet transfers are paid out by hand: nothing moves on its own. This finds the ones that
     * have waited longer than they should and tells the operations inbox, once per transfer.
     *
     * @return int how many transfers were newly reported
     */
    public function alertOverdue(?Carbon $time = null): int
    {
        $time = ($time ?? now())->copy();
        $cutoff = $time->copy()->subMinutes(max(1, (int) config('services.mfs.payout_alert_minutes', 30)));

        $overdue = MfsTransfer::query()
            ->with('transaction')
            ->whereIn('status', ['pending', 'pending_review', 'processing'])
            ->where('created_at', '<=', $cutoff)
            ->orderBy('id')
            ->limit(200)
            ->get()
            ->filter(fn (MfsTransfer $transfer): bool => empty(($transfer->meta ?? [])['overdue_alerted_at']))
            ->values();

        if ($overdue->isEmpty()) {
            return 0;
        }

        $details = [];
        foreach ($overdue as $transfer) {
            $details[(string) $transfer->reference] = sprintf(
                '%s %s to %s %s · %s · waiting %d min',
                number_format((float) $transfer->payout_amount, 2),
                $transfer->payout_currency,
                $transfer->provider ?: 'wallet',
                $transfer->recipient_mobile ?: '-',
                $transfer->status,
                (int) $transfer->created_at?->diffInMinutes($time),
            );
        }

        try {
            app(ResendMailService::class)->sendAppNotification(
                (string) config('services.mfs.ops_inbox'),
                sprintf('%d wallet transfer%s waiting to be sent', $overdue->count(), $overdue->count() === 1 ? '' : 's'),
                'Wallet transfers are waiting',
                'These have waited longer than they should. Send each one, then mark it done with '
                .'`php artisan mfs:set-status <reference> completed --provider-ref=<wallet transaction ID>`, '
                .'or `failed` to refund the sender.',
                $details,
            );
        } catch (\Throwable) {
            // Try again on the next run rather than marking these as reported.
            return 0;
        }

        foreach ($overdue as $transfer) {
            $meta = is_array($transfer->meta) ? $transfer->meta : [];
            $meta['overdue_alerted_at'] = $time->toIso8601String();
            $transfer->forceFill(['meta' => $meta])->save();
        }

        return $overdue->count();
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

    /**
     * Operations moves a transfer on by hand: `processing` once they start sending it (the sender
     * can no longer cancel), `completed` only with the wallet's own transaction ID as proof it was
     * paid, or `failed` to give the sender everything back.
     */
    public function manuallySetStatus(
        Transaction|MfsTransfer $transaction,
        string $status,
        ?string $note = null,
        string $actor = 'ops',
        ?string $providerReference = null,
    ): Transaction {
        $normalized = strtolower(trim($status));
        $allowed = ['pending_review', 'processing', 'completed', 'success', 'failed'];
        if (! in_array($normalized, $allowed, true)) {
            throw ValidationException::withMessages([
                'status' => ['Unsupported MFS status update.'],
            ]);
        }

        $providerReference = trim((string) $providerReference);
        if (in_array($normalized, ['completed', 'success'], true) && $providerReference === '') {
            throw ValidationException::withMessages([
                'provider_reference' => ['Give the wallet’s transaction ID to mark a transfer as delivered.'],
            ]);
        }

        return DB::transaction(function () use ($transaction, $normalized, $note, $actor, $providerReference): Transaction {
            $transfer = $this->resolveTransferForUpdate($transaction);
            $time = now();

            $current = strtolower(trim((string) $transfer->status));
            if (in_array($current, ['success', 'completed', 'failed', 'cancelled'], true)) {
                throw ValidationException::withMessages([
                    'status' => ['This transfer is already '.$current.' and can’t be changed.'],
                ]);
            }

            if ($providerReference !== '') {
                $transfer->provider_reference = $providerReference;
            }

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

        // Nothing advances with the clock: a transfer waits in the queue until operations sends it
        // and says so (see manuallySetStatus). A brand-new one only gets its timeline set up.
        if ($status === 'processing' || ($status === 'pending_review' && ! empty($transfer->timeline))) {
            return ['bucket' => $status, 'transfer' => $transfer];
        }

        return DB::transaction(function () use ($transfer, $time): array {
            $freshTransfer = $this->resolveTransferForUpdate($transfer);
            $this->applyPendingReviewState($freshTransfer, $time);

            return ['bucket' => 'pending_review', 'transfer' => $freshTransfer];
        });
    }

    private function applyPendingReviewState(
        MfsTransfer $transfer,
        Carbon $queuedAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $meta = $this->stamp($transfer, 'queued', $queuedAt);
        $timeline = $this->timeline($transfer, $meta, 'queued', $note);

        $this->persistState($transfer, 'pending_review', $timeline, $actor, $note ?: 'Waiting to be sent.', $meta);
    }

    private function applyProcessingState(
        MfsTransfer $transfer,
        Carbon $sendingAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $previousStatus = strtolower(trim((string) $transfer->status));
        $meta = $this->stamp($transfer, 'sending', $sendingAt);
        $timeline = $this->timeline($transfer, $meta, 'sending', $note);

        $this->persistState($transfer, 'processing', $timeline, $actor, $note ?: 'Being sent to the wallet.', $meta);

        if ($previousStatus !== 'processing') {
            $this->notifyStatusChange($transfer, 'processing');
        }
    }

    private function applyCompletedState(
        MfsTransfer $transfer,
        Carbon $deliveredAt,
        ?string $note = null,
        string $actor = 'system',
    ): void {
        $previousStatus = strtolower(trim((string) $transfer->status));
        $meta = $this->stamp($transfer, 'delivered', $deliveredAt);
        $timeline = $this->timeline($transfer, $meta, 'delivered', $note);

        $this->persistState($transfer, 'success', $timeline, $actor, $note ?: 'Delivered to the wallet.', $meta);

        if ($previousStatus !== 'success') {
            $this->notifyStatusChange($transfer, 'completed');
        }
    }

    /**
     * Records when a transfer reached a stage, once: the timeline shows real times, never ones
     * worked out backwards from the end.
     *
     * @return array<string, mixed>
     */
    private function stamp(MfsTransfer $transfer, string $stage, Carbon $at): array
    {
        $meta = is_array($transfer->meta) ? $transfer->meta : [];
        $stamps = is_array($meta['stamps'] ?? null) ? $meta['stamps'] : [];
        $stamps[$stage] ??= $at->toIso8601String();
        $meta['stamps'] = $stamps;

        return $meta;
    }

    /**
     * The four steps the sender sees. `$reached` is how far the transfer has got; the step after
     * it is the one in progress.
     *
     * @param  array<string, mixed>  $meta
     * @return list<array<string, mixed>>
     */
    private function timeline(MfsTransfer $transfer, array $meta, string $reached, ?string $note = null): array
    {
        $stamps = is_array($meta['stamps'] ?? null) ? $meta['stamps'] : [];
        $wallet = trim((string) ($transfer->provider ?: ($meta['provider_name'] ?? ''))) ?: 'the wallet';
        $order = ['queued' => 1, 'sending' => 2, 'delivered' => 3];
        $level = $order[$reached] ?? 1;
        $state = fn (int $step): string => $step < $level || $level === 3 ? 'done' : ($step === $level ? 'active' : 'todo');
        $proof = $transfer->provider_reference ? ' Transaction ID: '.$transfer->provider_reference.'.' : '';

        return [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'The money left your NyZen balance.',
                'at' => optional($transfer->transaction()->first()?->created_at)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'validation',
                'label' => 'Waiting to be sent',
                'description' => $level === 1
                    ? ($note ?: 'We’re checking the wallet number, then sending it. You can still cancel.')
                    : 'The wallet number was checked.',
                'at' => $stamps['queued'] ?? null,
                'state' => $state(1),
            ],
            [
                'code' => 'processing',
                'label' => 'Sending',
                'description' => $level === 2
                    ? ($note ?: 'We’re sending it to '.$wallet.'. It can no longer be cancelled.')
                    : 'Sent to '.$wallet.'.',
                'at' => $stamps['sending'] ?? null,
                'state' => $state(2),
            ],
            [
                'code' => 'completed',
                'label' => 'Delivered',
                'description' => $level === 3
                    ? ($note ?: 'Delivered to '.$wallet.'.').$proof
                    : 'It shows in their '.$wallet.' account.',
                'at' => $stamps['delivered'] ?? null,
                'state' => $level === 3 ? 'done' : 'todo',
            ],
        ];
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
        $stamps = is_array($meta['stamps'] ?? null) ? $meta['stamps'] : [];
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'The money left your NyZen balance.',
                'at' => optional($transaction?->created_at)->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'validation',
                'label' => 'Waiting to be sent',
                'description' => 'The wallet number was checked.',
                'at' => $stamps['queued'] ?? null,
                'state' => 'done',
            ],
            [
                'code' => $cancelled ? 'cancelled' : 'processing',
                'label' => $cancelled ? 'Cancelled' : 'Not sent',
                'description' => $note,
                'at' => $failedAt->toIso8601String(),
                'state' => 'failed',
            ],
            [
                'code' => 'completed',
                'label' => 'Refunded',
                'description' => 'The full amount, fee included, went back to your balance.',
                'at' => $meta['refunded_at'] ?? null,
                'state' => empty($meta['reversal_transaction_ref']) ? 'todo' : 'done',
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
                'Your transfer is being sent',
                sprintf('We are sending %.2f %s to %s now.', $amount, $currency, $provider),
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
                'Transfer delivered',
                sprintf(
                    '%.2f %s reached %s.%s',
                    $amount,
                    $currency,
                    $provider,
                    $transfer->provider_reference ? ' Transaction ID: '.$transfer->provider_reference.'.' : '',
                ),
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
            // The transaction-to-transfer sync reads it from here; without it the ID would be wiped.
            $meta['provider_transaction_id'] = $transfer->provider_reference;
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
}
