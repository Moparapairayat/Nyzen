<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $user_id
 * @property int|null $wallet_id
 * @property int|null $transaction_id
 * @property string $reference
 * @property string $status
 * @property string|null $provider
 * @property string|null $provider_reference
 * @property string|null $recipient_name
 * @property string|null $recipient_mobile
 * @property string $source_currency
 * @property string $source_amount
 * @property string $source_fee
 * @property string $source_total_debit
 * @property string $payout_currency
 * @property string $payout_amount
 * @property array<int, array<string, mixed>>|null $timeline
 * @property array<string, mixed>|null $meta
 * @property \Illuminate\Support\Carbon|null $created_at
 * @property \Illuminate\Support\Carbon|null $updated_at
 */
class MfsTransfer extends Model
{
    protected $table = 'mfs_transfers';

    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'source_amount' => 'decimal:2',
            'source_fee' => 'decimal:2',
            'source_total_debit' => 'decimal:2',
            'payout_amount' => 'decimal:2',
            'recipient_total' => 'decimal:2',
            'delivered_amount' => 'decimal:2',
            'campaign_amount' => 'decimal:2',
            'fx_rate_to_payout' => 'decimal:8',
            'fx_rate_to_campaign' => 'decimal:8',
            'timeline' => 'array',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(Wallet::class);
    }

    public function transaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class);
    }
}
