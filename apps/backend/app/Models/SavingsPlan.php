<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SavingsPlan extends Model
{
    protected $fillable = [
        'user_id',
        'reference',
        'account_number',
        'account_number_encrypted',
        'account_number_hash',
        'account_number_last4',
        'partner_code',
        'partner_name',
        'plan_name',
        'badge',
        'country_code',
        'monthly_amount_bdt',
        'wallet_opening_debit_amount',
        'wallet_opening_debit_currency',
        'annual_rate',
        'tenure_months',
        'installments_paid',
        'total_contributed_bdt',
        'expected_profit_bdt',
        'estimated_maturity_bdt',
        'auto_pay',
        'status',
        'started_at',
        'next_debit_at',
        'last_debit_at',
        'grace_expires_at',
        'maturity_at',
        'matured_at',
        'last_missed_at',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'monthly_amount_bdt' => 'decimal:2',
            'wallet_opening_debit_amount' => 'decimal:2',
            'annual_rate' => 'decimal:2',
            'total_contributed_bdt' => 'decimal:2',
            'expected_profit_bdt' => 'decimal:2',
            'estimated_maturity_bdt' => 'decimal:2',
            'auto_pay' => 'boolean',
            'started_at' => 'datetime',
            'next_debit_at' => 'datetime',
            'last_debit_at' => 'datetime',
            'grace_expires_at' => 'datetime',
            'maturity_at' => 'datetime',
            'matured_at' => 'datetime',
            'last_missed_at' => 'datetime',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function events(): HasMany
    {
        return $this->hasMany(SavingsPlanEvent::class)->latest('occurred_at');
    }
}
