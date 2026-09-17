<?php

namespace App\Support;

use App\Models\KycAccessLog;
use App\Models\KycSubmission;
use Illuminate\Http\Request;

class KycAccessLogger
{
    /**
     * @param  array<string,mixed>  $meta
     */
    public static function log(
        string $action,
        ?KycSubmission $submission = null,
        ?Request $request = null,
        string $actorType = 'user',
        ?int $actorId = null,
        array $meta = [],
    ): void {
        try {
            $user = $request?->user();
            KycAccessLog::query()->create([
                'user_id' => (int) ($submission?->user_id ?? $user?->id ?? 0) ?: null,
                'kyc_submission_id' => $submission?->id,
                'actor_type' => $actorType,
                'actor_id' => $actorId ?: ($user?->id ? (int) $user->id : null),
                'action' => $action,
                'ip_address' => (string) ($request?->ip() ?? ''),
                'user_agent' => substr((string) ($request?->userAgent() ?? ''), 0, 500),
                'meta' => $meta === [] ? null : $meta,
            ]);
        } catch (\Throwable) {
            // Best-effort audit logging should never break the main flow.
        }
    }
}
