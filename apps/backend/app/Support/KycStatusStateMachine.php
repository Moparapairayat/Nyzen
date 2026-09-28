<?php

namespace App\Support;

use RuntimeException;

class KycStatusStateMachine
{
    public static function normalize(string $status): string
    {
        $value = strtolower(trim($status));
        $value = str_replace(['-', '_'], ' ', $value);
        $value = preg_replace('/\s+/', ' ', $value) ?? $value;

        return match ($value) {
            '', 'not started', 'not started flow' => 'not_started',
            // Opened, or sent back to redo a step: nothing waiting for review.
            'pending', 'created', 'session created', 'in progress', 'awaiting user', 'resubmitted' => 'session_created',
            'submitted', 'in review', 'pending review', 'manual review', 'processing', 'started' => 'in_review',
            'approved', 'verified', 'success', 'completed' => 'approved',
            'rejected', 'declined', 'failed' => 'rejected',
            // "Kyc Expired": a past approval has aged out and must be done again.
            'expired', 'abandoned', 'canceled', 'cancelled', 'kyc expired' => 'expired',
            'escalated' => 'escalated',
            default => $value,
        };
    }

    public static function canTransition(string $from, string $to): bool
    {
        $fromStatus = self::normalize($from);
        $toStatus = self::normalize($to);

        if ($fromStatus === $toStatus) {
            return true;
        }

        $graph = config('kyc.transitions', []);
        if (! is_array($graph)) {
            return false;
        }

        $allowed = $graph[$fromStatus] ?? null;
        if (! is_array($allowed)) {
            return false;
        }

        return in_array($toStatus, $allowed, true);
    }

    public static function assertTransition(string $from, string $to): void
    {
        if (! self::canTransition($from, $to)) {
            throw new RuntimeException("Invalid KYC transition from {$from} to {$to}.");
        }
    }

    public static function isTerminal(string $status): bool
    {
        return in_array(
            self::normalize($status),
            array_map(
                static fn ($item): string => self::normalize((string) $item),
                (array) config('kyc.terminal_statuses', []),
            ),
            true,
        );
    }
}
