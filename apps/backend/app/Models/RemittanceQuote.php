<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RemittanceQuote extends Model
{
    protected $fillable = [
        'user_id',
        'quote_id',
        'status',
        'corridor_id',
        'delivery_method',
        'source_currency',
        'payout_currency',
        'source_amount',
        'source_fee',
        'total_debit',
        'payout_amount',
        'payout_fee',
        'recipient_gets',
        'fx_rate',
        'expires_at',
        'used_at',
        'payload',
    ];

    protected function casts(): array
    {
        return [
            'source_amount' => 'decimal:2',
            'source_fee' => 'decimal:2',
            'total_debit' => 'decimal:2',
            'payout_amount' => 'decimal:2',
            'payout_fee' => 'decimal:2',
            'recipient_gets' => 'decimal:2',
            'fx_rate' => 'decimal:8',
            'expires_at' => 'datetime',
            'used_at' => 'datetime',
            'payload' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
