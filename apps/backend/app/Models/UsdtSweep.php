<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * USDT moved from a customer's sub-account to NyZen's main ZiiroPay account (see UsdtSweepService).
 *
 * @property int $id
 * @property int $user_id
 * @property string $sub_id
 * @property string $network
 * @property string $to_address
 * @property string $amount
 * @property string|null $provider_fee
 * @property string $status
 * @property string|null $provider_reference
 * @property string|null $tx_hash
 * @property string|null $failure_reason
 * @property array<string, mixed>|null $provider_payload
 * @property \Illuminate\Support\Carbon|null $completed_at
 * @property \Illuminate\Support\Carbon|null $created_at
 */
class UsdtSweep extends Model
{
    public const SUBMITTED = 'submitted';

    public const COMPLETED = 'completed';

    public const FAILED = 'failed';

    protected $fillable = [
        'user_id', 'sub_id', 'network', 'to_address', 'amount', 'provider_fee', 'status',
        'provider_reference', 'tx_hash', 'failure_reason', 'provider_payload', 'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'provider_fee' => 'decimal:6',
            'provider_payload' => 'array',
            'completed_at' => 'datetime',
        ];
    }

    /** What left the sub-account: the amount and ZiiroPay's fee on it. */
    public function totalOut(): float
    {
        return round((float) $this->amount + (float) $this->provider_fee, 6);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
