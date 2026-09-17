<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class InvestmentPosition extends Model
{
    protected $fillable = [
        'user_id',
        'reference',
        'product_code',
        'title',
        'subtitle',
        'badge',
        'risk_level',
        'country_code',
        'principal_bdt',
        'principal_currency',
        'wallet_debit_amount',
        'wallet_debit_currency',
        'wallet_fee_amount',
        'wallet_total_debit_amount',
        'fx_rate_to_bdt',
        'expected_apy',
        'tenure_months',
        'payout_frequency',
        'status',
        'started_at',
        'next_payout_at',
        'maturity_at',
        'last_payout_at',
        'total_profit_paid_bdt',
        'estimated_profit_bdt',
        'estimated_total_value_bdt',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'principal_bdt' => 'decimal:2',
            'wallet_debit_amount' => 'decimal:2',
            'wallet_fee_amount' => 'decimal:2',
            'wallet_total_debit_amount' => 'decimal:2',
            'fx_rate_to_bdt' => 'decimal:8',
            'expected_apy' => 'decimal:2',
            'total_profit_paid_bdt' => 'decimal:2',
            'estimated_profit_bdt' => 'decimal:2',
            'estimated_total_value_bdt' => 'decimal:2',
            'started_at' => 'datetime',
            'next_payout_at' => 'datetime',
            'maturity_at' => 'datetime',
            'last_payout_at' => 'datetime',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function events(): HasMany
    {
        return $this->hasMany(InvestmentPositionEvent::class)->latest('occurred_at');
    }
}
