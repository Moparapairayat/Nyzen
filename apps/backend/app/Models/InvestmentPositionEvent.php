<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class InvestmentPositionEvent extends Model
{
    protected $fillable = [
        'investment_position_id',
        'user_id',
        'event_type',
        'title',
        'description',
        'amount_bdt',
        'wallet_amount',
        'wallet_currency',
        'related_reference',
        'occurred_at',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'amount_bdt' => 'decimal:2',
            'wallet_amount' => 'decimal:2',
            'occurred_at' => 'datetime',
            'meta' => 'array',
        ];
    }

    public function investmentPosition(): BelongsTo
    {
        return $this->belongsTo(InvestmentPosition::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
