<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\User;
use App\Models\Wallet;

/**
 * The alerts people ask for in their notification settings: a large payment leaving the wallet,
 * and the balance dropping below a line they chose.
 */
class SmartAlertService
{
    public function __construct(
        private readonly UserNotificationService $notifications,
    ) {}

    /** Called after money moves; only debits that went through can trigger anything. */
    public function afterMovement(User $user, Transaction $transaction, ?Wallet $wallet): void
    {
        if (strtolower((string) $transaction->direction) !== 'debit') {
            return;
        }
        if (preg_match('/fail|reject|cancel|error|revers/', strtolower((string) $transaction->status))) {
            return;
        }

        $settings = $this->notifications->settingsFor($user);
        $preferences = is_array($settings->preferences) ? $settings->preferences : [];
        $currency = strtoupper((string) $transaction->currency);
        $amount = abs((float) $transaction->amount);
        $moved = abs((float) ($transaction->net_amount ?: $transaction->amount));

        $large = $this->rule($preferences['large_payment'] ?? null, $currency);
        if ($large !== null && $amount >= $large) {
            $this->notifications->notify(
                $user,
                'Large payment',
                sprintf('%s %s just left your wallet. Not you? Freeze your cards and contact us.', $this->money($amount), $currency),
                [
                    'category' => 'transactions',
                    'type' => 'large_payment',
                    'amount' => $amount,
                    'currency' => $currency,
                    'reference' => (string) $transaction->tx_ref,
                ],
                ['category' => 'transactions', 'type' => 'large_payment', 'send_push' => true],
            );
        }

        $low = $this->rule($preferences['low_balance'] ?? null, $currency);
        if ($low !== null && $wallet instanceof Wallet) {
            $after = (float) $wallet->balance;
            $before = $after + $moved;
            // Only on the way down through the line, so it does not repeat with every small payment.
            if ($after < $low && $before >= $low) {
                $this->notifications->notify(
                    $user,
                    'Your balance is running low',
                    sprintf('You have %s %s left. Add money to keep payments going.', $this->money($after), $currency),
                    [
                        'category' => 'transactions',
                        'type' => 'low_balance',
                        'amount' => $after,
                        'currency' => $currency,
                        'reference' => (string) $transaction->tx_ref,
                    ],
                    ['category' => 'transactions', 'type' => 'low_balance', 'send_push' => true],
                );
            }
        }
    }

    /** The threshold of an enabled rule in this currency, or null. */
    private function rule(mixed $rule, string $currency): ?float
    {
        if (! is_array($rule) || ! ($rule['enabled'] ?? false)) {
            return null;
        }
        $threshold = (float) ($rule['threshold'] ?? 0);
        if ($threshold <= 0 || strtoupper((string) ($rule['currency'] ?? $currency)) !== $currency) {
            return null;
        }

        return $threshold;
    }

    private function money(float $value): string
    {
        return number_format($value, 2, '.', ',');
    }
}
