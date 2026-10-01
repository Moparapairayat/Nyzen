<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Bills, education fees and bank transfers are paid out by hand: the wallet is charged when the
 * person submits, and operations then pays the biller, the institution or the bank. This moves
 * one along once that's done: sending, paid (with the receiving side's own reference), or
 * failed, which gives back everything that was taken, fee included.
 */
class ManualPayoutService
{
    public const TYPES = [
        'bill_pay' => 'Bill payment',
        'education_fee' => 'Education fee',
        'bank_transfer' => 'Bank transfer',
    ];

    private const OPEN = ['pending', 'pending_review', 'processing'];

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
    ) {}

    /** The payouts still waiting, oldest first. */
    public function queue(?string $type = null): \Illuminate\Support\Collection
    {
        return Transaction::query()
            ->whereIn('type', $type ? [$type] : array_keys(self::TYPES))
            ->where('direction', 'debit')
            ->whereIn('status', self::OPEN)
            ->orderBy('id')
            ->limit(500)
            ->get();
    }

    public function find(string $reference): ?Transaction
    {
        $reference = urldecode(trim($reference));

        return Transaction::query()
            ->whereIn('type', array_keys(self::TYPES))
            ->where('direction', 'debit')
            ->where(fn ($query) => $query->where('tx_ref', $reference)->orWhere('id', ctype_digit($reference) ? (int) $reference : 0))
            ->first();
    }

    public function setStatus(Transaction $payout, string $status, ?string $providerReference = null, ?string $note = null): Transaction
    {
        $status = strtolower(trim($status));
        if (! in_array($status, ['processing', 'completed', 'failed'], true)) {
            throw ValidationException::withMessages(['status' => ['Use processing, completed or failed.']]);
        }
        $providerReference = trim((string) $providerReference);
        if ($status === 'completed' && $providerReference === '') {
            throw ValidationException::withMessages([
                'provider_reference' => ['Give the biller’s, school’s or bank’s own reference to mark it paid.'],
            ]);
        }

        $updated = DB::transaction(function () use ($payout, $status, $providerReference, $note): Transaction {
            $tx = Transaction::query()->whereKey($payout->id)->lockForUpdate()->firstOrFail();
            $current = strtolower((string) $tx->status);
            if (! in_array($current, self::OPEN, true)) {
                throw ValidationException::withMessages([
                    'status' => ["This payment is already {$current} and can’t be changed."],
                ]);
            }

            $rawMeta = $tx->getAttribute('meta');
            $meta = is_array($rawMeta) ? $rawMeta : [];
            $now = now()->toIso8601String();
            $meta['status'] = $status;
            $meta['manual_updates'][] = array_filter(['status' => $status, 'at' => $now, 'note' => $note, 'reference' => $providerReference ?: null]);
            if ($providerReference !== '') {
                $meta['provider_reference'] = $providerReference;
            }
            if ($note) {
                $meta['status_note'] = $note;
            }

            if ($status === 'failed') {
                $user = User::query()->findOrFail($tx->user_id);
                $total = (float) ($meta['source_total_debit'] ?? $meta['total_debit'] ?? abs((float) $tx->net_amount));
                if ($total <= 0) {
                    $total = (float) $tx->amount + (float) $tx->fee;
                }
                $refund = $this->walletFlow->record(
                    $user,
                    $this->walletFlow->walletFor($user, (string) $tx->currency),
                    (string) $tx->type,
                    'credit',
                    $total,
                    min((float) $tx->fee, $total),
                    $total,
                    self::TYPES[$tx->type].' refunded: '.$tx->tx_ref,
                    [
                        'reversal_for' => $tx->tx_ref,
                        'counterparty' => ['type' => 'SYSTEM', 'name' => 'NyZen'],
                    ],
                    'success',
                    idempotencyKey: 'refund:'.$tx->tx_ref,
                );
                $meta['reversal_transaction_ref'] = $refund->tx_ref;
                $meta['refunded_at'] = $now;
            }

            // A bill already being paid stays where it is when it's marked sending again.
            if (! ($status === 'processing' && $current === 'processing')) {
                $meta = $this->moveTimeline($meta, $status, $now, $note);
            }
            $tx->update(['status' => $status === 'completed' ? 'success' : $status, 'meta' => $meta]);

            return $tx->fresh();
        });

        $this->notify($updated, $status, $note);

        return $updated;
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array<string, mixed>
     */
    private function moveTimeline(array $meta, string $status, string $now, ?string $note): array
    {
        foreach (['timeline', 'bank_transfer.status_timeline'] as $path) {
            $steps = data_get($meta, $path);
            if (! is_array($steps) || $steps === []) {
                continue;
            }
            $touched = false;
            $steps = array_map(function ($step) use ($status, $now, $note, &$touched) {
                if (! is_array($step) || ($step['state'] ?? '') === 'done') {
                    return $step;
                }
                if ($status === 'completed') {
                    return array_merge($step, ['state' => 'done', 'at' => $step['at'] ?? $now]);
                }
                // Failed: the step it stopped at says why. Sending: the next step starts.
                if ($status === 'failed' && ! $touched) {
                    $touched = true;

                    return array_merge($step, ['state' => 'failed', 'at' => $now, 'description' => $note ?: 'This payment couldn’t be completed. Your money is back in your wallet.']);
                }
                // Sending, from review: the review step is done and the next one starts.
                if ($status === 'processing' && ($step['state'] ?? '') === 'active') {
                    return array_merge($step, ['state' => 'done', 'at' => $step['at'] ?? $now]);
                }
                if ($status === 'processing' && ! $touched && ($step['state'] ?? '') === 'todo') {
                    $touched = true;

                    return array_merge($step, ['state' => 'active', 'at' => $now]);
                }

                return $step;
            }, $steps);
            data_set($meta, $path, array_values($steps));
        }
        if (data_get($meta, 'bank_transfer')) {
            data_set($meta, 'bank_transfer.current_step', $status === 'completed' ? 'completed' : ($status === 'failed' ? 'failed' : 'bank_processing'));
        }

        return $meta;
    }

    private function notify(Transaction $tx, string $status, ?string $note): void
    {
        $user = User::query()->find($tx->user_id);
        if (! $user instanceof User) {
            return;
        }
        $what = self::TYPES[$tx->type] ?? 'Payment';
        $amount = sprintf('%.2f %s', (float) $tx->amount, strtoupper((string) $tx->currency));
        [$title, $body] = match ($status) {
            'processing' => ["{$what} on its way", "We’re paying your {$amount} now."],
            'completed' => ["{$what} done", "Your {$amount} has been paid."],
            default => ["{$what} couldn’t go through", ($note ? $note.' ' : '')."{$amount} and the fee are back in your wallet."],
        };
        $this->notifications->notify(
            $user,
            $title,
            $body,
            ['category' => 'transactions', 'type' => $tx->type.'_'.$status, 'reference' => $tx->tx_ref, 'status' => $status],
            ['category' => 'transactions', 'type' => $tx->type.'_'.$status],
        );
    }
}
