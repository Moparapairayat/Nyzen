<?php

namespace App\Models;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Facades\Crypt;

/**
 * @property-read ?User $user
 * @property array<string>|null $risk_flags
 * @property string|null $escalation_reason
 */
class KycSubmission extends Model
{
    private const ENCRYPT_PREFIX = 'enc::';

    private const APPROVED_STATUSES = ['approved', 'verified', 'success'];

    protected $fillable = [
        'user_id',
        'level',
        'tier',
        'status',
        'risk_score',
        'risk_level',
        'risk_flags',
        'escalation_required',
        'escalation_reason',
        'provider',
        'provider_session_id',
        'provider_session_token',
        'provider_verification_url',
        'provider_reference_id',
        'provider_status',
        'provider_decision',
        'provider_payload',
        'provider_payload_encrypted',
        'status_history',
        'status_changed_at',
        'provider_last_webhook_at',
        'last_provider_sync_at',
        'webhook_last_event_id',
        'webhook_last_event_hash',
        'retention_expires_at',
        'pii_redacted_at',
        'document_type',
        'document_number',
        'front_image_path',
        'back_image_path',
        'selfie_path',
        'submitted_at',
        'reviewed_at',
        'reviewed_by',
        'rejection_reason',
        'rejection_reason_code',
        'rejection_reason_i18n',
    ];

    protected function casts(): array
    {
        return [
            'submitted_at' => 'datetime',
            'reviewed_at' => 'datetime',
            'provider_payload' => 'array',
            'status_history' => 'array',
            'risk_flags' => 'array',
            'rejection_reason_i18n' => 'array',
            'provider_last_webhook_at' => 'datetime',
            'status_changed_at' => 'datetime',
            'last_provider_sync_at' => 'datetime',
            'retention_expires_at' => 'datetime',
            'pii_redacted_at' => 'datetime',
            'escalation_required' => 'boolean',
            'risk_score' => 'integer',
        ];
    }

    public function setProviderSessionTokenAttribute(?string $value): void
    {
        $token = trim((string) $value);
        if ($token === '') {
            $this->attributes['provider_session_token'] = null;

            return;
        }

        if (str_starts_with($token, self::ENCRYPT_PREFIX)) {
            $this->attributes['provider_session_token'] = $token;

            return;
        }

        $this->attributes['provider_session_token'] = self::ENCRYPT_PREFIX.Crypt::encryptString($token);
    }

    public function getProviderSessionTokenAttribute(?string $value): ?string
    {
        $raw = trim((string) $value);
        if ($raw === '') {
            return null;
        }

        if (! str_starts_with($raw, self::ENCRYPT_PREFIX)) {
            // Backward compatibility with older plain values.
            return $raw;
        }

        $cipher = substr($raw, strlen(self::ENCRYPT_PREFIX));
        try {
            return Crypt::decryptString($cipher);
        } catch (DecryptException) {
            return null;
        }
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by');
    }

    public static function effectiveForUser(int $userId): ?self
    {
        if ($userId <= 0) {
            return null;
        }

        $approved = static::query()
            ->where('user_id', $userId)
            ->whereIn('status', self::APPROVED_STATUSES)
            ->latest('id')
            ->first();
        if ($approved instanceof self) {
            return $approved;
        }

        return static::query()
            ->where('user_id', $userId)
            ->latest('id')
            ->first();
    }

    public static function effectiveStatusForUser(int $userId, string $default = 'not_started'): string
    {
        $effective = static::effectiveForUser($userId);
        if ($effective instanceof self) {
            return static::normalizeStatus((string) $effective->status);
        }

        return static::normalizeStatus($default);
    }

    /**
     * The one number the app reads for where identity verification stands:
     * 0 not started (or lapsed, start again), 1 approved, 2 sent and in review, 3 rejected,
     * 4 opened but not sent yet (the person left the check part-way).
     */
    public static function appFlag(?string $status): int
    {
        $value = str_replace(['-', ' '], '_', strtolower(trim((string) $status)));

        return match ($value) {
            'approved', 'verified', 'success', 'completed' => 1,
            'pending', 'submitted', 'processing', 'in_review', 'pending_review', 'manual_review', 'escalated' => 2,
            'rejected', 'declined', 'failed' => 3,
            'session_created', 'created', 'started', 'in_progress' => 4,
            default => 0,
        };
    }

    public static function normalizeStatus(?string $status): string
    {
        $value = strtolower(trim((string) $status));

        return $value !== '' ? $value : 'not_started';
    }

    public static function isApprovedStatus(?string $status): bool
    {
        return in_array(static::normalizeStatus($status), self::APPROVED_STATUSES, true);
    }
}
