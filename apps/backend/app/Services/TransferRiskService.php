<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\User;
use Illuminate\Support\Carbon;

class TransferRiskService
{
    private const MAX_SINGLE_USD = 5000.00;

    private const MAX_DAILY_USD = 15000.00;

    private const MAX_DAILY_COUNT = 25;

    private const NEW_RECIPIENT_SOFT_USD = 300.00;

    private const NEW_RECIPIENT_HARD_USD = 1000.00;

    private const HIGH_AMOUNT_REVIEW_USD = 1000.00;

    private const RAPID_WINDOW_MINUTES = 2;

    private const RAPID_WINDOW_MAX_COUNT = 3;

    private const RAPID_COOLDOWN_SECONDS = 90;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
    ) {}

    /**
     * @return array{
     *   blocked:bool,
     *   reason_code:string|null,
     *   message:string|null,
     *   requires_confirmation:bool,
     *   recipient_is_new:bool,
     *   recommended_action:string,
     *   warnings:list<string>,
     *   flags:array<string, bool>,
     *   limits:array<string, float|int>,
     *   metrics:array<string, mixed>
     * }
     */
    public function evaluate(User $sender, User $recipient, float $amount, string $currency): array
    {
        $now = now();
        $normalizedCurrency = strtoupper(trim($currency));
        $amountUsd = $this->walletFlow->convertAmount($amount, $normalizedCurrency, 'USD');
        $dayStart = $now->copy()->startOfDay();

        $dailyTransfers = Transaction::query()
            ->where('user_id', $sender->id)
            ->where('type', 'transfer')
            ->where('direction', 'debit')
            ->where('created_at', '>=', $dayStart)
            ->get(['amount', 'currency', 'created_at']);

        $dailyCount = $dailyTransfers->count();
        $dailyAmountUsd = $dailyTransfers
            ->reduce(function (float $carry, Transaction $tx): float {
                return $carry + $this->walletFlow->convertAmount(
                    (float) $tx->amount,
                    strtoupper((string) $tx->currency),
                    'USD',
                );
            }, 0.0);

        $recipientHistoryCount = Transaction::query()
            ->where('user_id', $sender->id)
            ->where('type', 'transfer')
            ->where('direction', 'debit')
            ->whereRaw("JSON_UNQUOTE(JSON_EXTRACT(meta, '$.counterparty.id')) = ?", [(string) $recipient->id])
            ->count();

        $recipientLastTransfer = Transaction::query()
            ->where('user_id', $sender->id)
            ->where('type', 'transfer')
            ->where('direction', 'debit')
            ->whereRaw("JSON_UNQUOTE(JSON_EXTRACT(meta, '$.counterparty.id')) = ?", [(string) $recipient->id])
            ->latest('id')
            ->first(['created_at']);

        $rapidWindowStart = $now->copy()->subMinutes(self::RAPID_WINDOW_MINUTES);
        $rapidTransfers = Transaction::query()
            ->where('user_id', $sender->id)
            ->where('type', 'transfer')
            ->where('direction', 'debit')
            ->where('created_at', '>=', $rapidWindowStart)
            ->latest('id')
            ->get(['created_at']);

        $rapidCount = $rapidTransfers->count();
        $rapidLastTransferAt = $rapidTransfers->first()?->created_at;
        $cooldownRemaining = $this->cooldownRemainingSeconds($rapidLastTransferAt, $now);

        $recipientIsNew = $recipientHistoryCount === 0;
        $highAmount = $amountUsd >= self::HIGH_AMOUNT_REVIEW_USD;
        $rapidVelocity = $rapidCount >= self::RAPID_WINDOW_MAX_COUNT;
        $requiresConfirmation = $recipientIsNew || $highAmount;

        $warnings = [];
        if ($recipientIsNew) {
            $warnings[] = 'You are sending to a new recipient. Verify mobile/username before confirming.';
        }
        if ($highAmount) {
            $warnings[] = 'This is a high-value transfer. Double-check recipient details and amount.';
        }
        if ($rapidVelocity) {
            $warnings[] = 'Multiple transfers detected in a short time window.';
        }

        $blockedCode = null;
        $blockedMessage = null;
        if ($amountUsd > self::MAX_SINGLE_USD) {
            $blockedCode = 'TRANSFER_SINGLE_LIMIT_EXCEEDED';
            $blockedMessage = 'Single transfer limit exceeded. Reduce amount and retry.';
        } elseif (($dailyAmountUsd + $amountUsd) > self::MAX_DAILY_USD) {
            $blockedCode = 'TRANSFER_DAILY_LIMIT_EXCEEDED';
            $blockedMessage = 'Daily transfer amount limit reached. Try again later.';
        } elseif (($dailyCount + 1) > self::MAX_DAILY_COUNT) {
            $blockedCode = 'TRANSFER_DAILY_COUNT_LIMIT';
            $blockedMessage = 'Daily transfer count limit reached. Try again tomorrow.';
        } elseif ($recipientIsNew && $amountUsd > self::NEW_RECIPIENT_HARD_USD) {
            $blockedCode = 'TRANSFER_NEW_RECIPIENT_LIMIT';
            $blockedMessage = 'New recipient limit exceeded. Complete a smaller first transfer.';
        } elseif ($rapidVelocity && $cooldownRemaining > 0) {
            $blockedCode = 'TRANSFER_COOLDOWN_ACTIVE';
            $blockedMessage = 'Too many transfers in a short time. Wait and retry.';
        }

        return [
            'blocked' => $blockedCode !== null,
            'reason_code' => $blockedCode,
            'message' => $blockedMessage,
            'requires_confirmation' => $requiresConfirmation,
            'recipient_is_new' => $recipientIsNew,
            'recommended_action' => $blockedCode === 'TRANSFER_COOLDOWN_ACTIVE'
                ? 'retry_later'
                : ($blockedCode !== null ? 'contact_support_if_needed' : 'proceed'),
            'warnings' => $warnings,
            'flags' => [
                'new_recipient' => $recipientIsNew,
                'high_amount' => $highAmount,
                'rapid_velocity' => $rapidVelocity,
            ],
            'limits' => [
                'single_max_usd' => self::MAX_SINGLE_USD,
                'daily_max_usd' => self::MAX_DAILY_USD,
                'daily_count_max' => self::MAX_DAILY_COUNT,
                'new_recipient_soft_usd' => self::NEW_RECIPIENT_SOFT_USD,
                'new_recipient_hard_usd' => self::NEW_RECIPIENT_HARD_USD,
            ],
            'metrics' => [
                'currency' => $normalizedCurrency,
                'amount_usd' => round($amountUsd, 2),
                'daily_sent_usd' => round($dailyAmountUsd, 2),
                'daily_sent_count' => $dailyCount,
                'rapid_window_count' => $rapidCount,
                'cooldown_remaining_seconds' => $cooldownRemaining,
                'recipient_transfer_count' => $recipientHistoryCount,
                'recipient_last_transfer_at' => optional($recipientLastTransfer?->created_at)->toIso8601String(),
            ],
        ];
    }

    private function cooldownRemainingSeconds(mixed $lastTransferAt, Carbon $now): int
    {
        if (! $lastTransferAt instanceof Carbon) {
            return 0;
        }

        $elapsed = $lastTransferAt->diffInSeconds($now);
        if ($elapsed >= self::RAPID_COOLDOWN_SECONDS) {
            return 0;
        }

        return max(0, self::RAPID_COOLDOWN_SECONDS - $elapsed);
    }
}
