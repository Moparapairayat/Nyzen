<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $user_id
 * @property int $usdt_deposit_address_id
 * @property string $coin
 * @property string $tx_hash
 * @property string $amount
 * @property string $fee
 * @property string $credited_amount
 * @property string $credited_currency
 * @property string $status
 * @property string|null $hold_reason
 * @property string|null $transaction_ref
 * @property array<string, mixed>|null $provider_payload
 * @property \Illuminate\Support\Carbon|null $credited_at
 * @property \Illuminate\Support\Carbon|null $created_at
 */
class UsdtDeposit extends Model
{
    public const CREDITED = 'credited';

    public const HELD = 'held';

    public const REJECTED = 'rejected';

    protected $fillable = [
        'user_id', 'usdt_deposit_address_id', 'coin', 'tx_hash', 'amount', 'fee', 'credited_amount', 'credited_currency',
        'status', 'hold_reason', 'transaction_ref', 'provider_payload', 'credited_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:6',
            'fee' => 'decimal:6',
            'credited_amount' => 'decimal:2',
            'provider_payload' => 'array',
            'credited_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<UsdtDepositAddress, $this> */
    public function depositAddress(): BelongsTo
    {
        return $this->belongsTo(UsdtDepositAddress::class, 'usdt_deposit_address_id');
    }
}
