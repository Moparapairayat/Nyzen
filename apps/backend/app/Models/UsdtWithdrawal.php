<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * USDT a customer sent out to an address of their choosing, from their own ZiiroPay sub-account.
 * The amount and fee leave their balance first; the row then follows the send until ZiiroPay
 * says it went, or it is paid back.
 *
 * @property int $id
 * @property int $user_id
 * @property string $coin
 * @property string $network
 * @property string $to_address
 * @property string $amount
 * @property string $fee
 * @property string|null $provider_fee
 * @property string $status
 * @property string|null $hold_reason
 * @property string|null $sub_id
 * @property string $mode
 * @property string|null $provider_reference
 * @property string|null $tx_hash
 * @property string|null $transaction_ref
 * @property string|null $refund_ref
 * @property array<string, mixed>|null $provider_payload
 * @property \Illuminate\Support\Carbon|null $submitted_at
 * @property \Illuminate\Support\Carbon|null $completed_at
 * @property \Illuminate\Support\Carbon|null $created_at
 */
class UsdtWithdrawal extends Model
{
    /** Taken from the balance; being handed to ZiiroPay. */
    public const SENDING = 'sending';

    /** Taken from the balance; waits for a person before it goes. */
    public const REVIEW = 'review';

    /** ZiiroPay accepted it and is sending it on chain. */
    public const SUBMITTED = 'submitted';

    public const COMPLETED = 'completed';

    /** Not sent: the money went back to the customer. */
    public const FAILED = 'failed';

    protected $fillable = [
        'user_id', 'coin', 'network', 'to_address', 'amount', 'fee', 'provider_fee', 'status', 'hold_reason', 'sub_id', 'mode',
        'provider_reference', 'tx_hash', 'transaction_ref', 'refund_ref', 'provider_payload', 'submitted_at', 'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'fee' => 'decimal:2',
            'provider_fee' => 'decimal:6',
            'provider_payload' => 'array',
            'submitted_at' => 'datetime',
            'completed_at' => 'datetime',
        ];
    }

    /**
     * Sends a person must look at: those held for review, and any stuck being handed to ZiiroPay
     * (the server stopped part way) for more than ten minutes.
     *
     * @param  \Illuminate\Database\Eloquent\Builder<self>  $query
     * @return \Illuminate\Database\Eloquent\Builder<self>
     */
    public function scopeNeedingAPerson(\Illuminate\Database\Eloquent\Builder $query): \Illuminate\Database\Eloquent\Builder
    {
        return $query->where(fn ($q) => $q->where('status', self::REVIEW)
            ->orWhere(fn ($stuck) => $stuck->where('status', self::SENDING)->where('updated_at', '<', now()->subMinutes(10))));
    }

    /** What left the customer's balance: the amount and our fee. */
    public function totalDebit(): float
    {
        return round((float) $this->amount + (float) $this->fee, 2);
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
