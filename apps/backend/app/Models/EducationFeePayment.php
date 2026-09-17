<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EducationFeePayment extends Model
{
    protected $table = 'education_fee_payments';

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
