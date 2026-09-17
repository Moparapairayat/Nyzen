<?php

namespace App\Support;

use App\Models\User;
use App\Models\UserDeviceToken;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Schema;

class KycRiskEvaluator
{
    /**
     * @param  array<string,mixed>|null  $sessionPayload
     * @param  array<string,mixed>|null  $decisionPayload
     * @return array{
     *   score:int,
     *   level:string,
     *   escalate:bool,
     *   flags:list<string>,
     *   reason:?string
     * }
     */
    public static function evaluate(
        User $user,
        ?array $sessionPayload = null,
        ?array $decisionPayload = null,
        ?Request $request = null,
    ): array {
        $flags = [];
        $score = 0;

        $ip = trim((string) ($request?->ip() ?? $user->ip_address ?? ''));
        /** @var bool|null $usersHasIpAddress */
        static $usersHasIpAddress = null;
        if ($usersHasIpAddress === null) {
            $usersHasIpAddress = Schema::hasColumn('users', 'ip_address');
        }

        if ($ip !== '' && $usersHasIpAddress) {
            $sharedIpThreshold = max((int) config('kyc.risk.shared_ip_threshold', 3), 2);
            $sharedCount = User::query()
                ->where('id', '!=', $user->id)
                ->where('ip_address', $ip)
                ->count();

            if ($sharedCount >= $sharedIpThreshold) {
                $flags[] = 'shared_ip_many_accounts';
                $score += 35;
            }
        }

        $headerDeviceToken = trim((string) (
            $request?->header('X-Device-Token')
            ?: $request?->header('x-device-token')
            ?: ''
        ));
        if ($headerDeviceToken !== '') {
            $deviceSharedCount = UserDeviceToken::query()
                ->where('token', $headerDeviceToken)
                ->where('user_id', '!=', $user->id)
                ->distinct('user_id')
                ->count('user_id');
            if ($deviceSharedCount > 0) {
                $flags[] = 'device_token_shared';
                $score += 25;
            }
        }

        $userCountry = strtoupper(trim((string) $user->country_code));
        $providerCountry = strtoupper(trim((string) (
            data_get($decisionPayload, 'country_code')
            ?: data_get($decisionPayload, 'country')
            ?: data_get($sessionPayload, 'country_code')
            ?: data_get($sessionPayload, 'country')
            ?: data_get($sessionPayload, 'session.country')
            ?: ''
        )));
        if ($userCountry !== '' && $providerCountry !== '' && $userCountry !== $providerCountry) {
            $flags[] = 'country_mismatch';
            $score += 30;
        }

        $providerStatus = strtolower(trim((string) (
            data_get($decisionPayload, 'status')
            ?: data_get($sessionPayload, 'status')
            ?: ''
        )));
        if (str_contains($providerStatus, 'manual') || str_contains($providerStatus, 'review')) {
            $flags[] = 'provider_manual_review';
            $score += 10;
        }

        $highThreshold = (int) config('kyc.risk.score_high_threshold', 50);
        $escalationThreshold = (int) config('kyc.risk.score_escalation_threshold', 70);

        $level = match (true) {
            $score >= $escalationThreshold => 'high',
            $score >= $highThreshold => 'medium',
            default => 'low',
        };
        $escalate = $score >= $escalationThreshold;

        $reason = null;
        if ($escalate) {
            $reason = implode(', ', $flags);
        }

        return [
            'score' => max(0, min(100, $score)),
            'level' => $level,
            'escalate' => $escalate,
            'flags' => array_values(array_unique($flags)),
            'reason' => $reason,
        ];
    }
}
