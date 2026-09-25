<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * @property int $id
 * @property int $payment_link_id
 * @property int|null $payer_user_id
 * @property string $payer_name
 * @property string $amount
 * @property string $currency
 * @property int|null $payer_transaction_id
 * @property int|null $receiver_transaction_id
 * @property string $channel
 * @property \Illuminate\Support\Carbon|null $created_at
 */
class PaymentLinkPayment extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
        ];
    }

    /** @return BelongsTo<PaymentLink, $this> */
    public function link(): BelongsTo
    {
        return $this->belongsTo(PaymentLink::class, 'payment_link_id');
    }

    /** @return BelongsTo<Transaction, $this> */
    public function payerTransaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class, 'payer_transaction_id');
    }

    /** @return BelongsTo<Transaction, $this> */
    public function receiverTransaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class, 'receiver_transaction_id');
    }
}
