<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Loan extends Model
{
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'score' => 'integer',
            'principal_bdt' => 'decimal:2',
            'service_fee_bdt' => 'decimal:2',
            'total_repayable_bdt' => 'decimal:2',
            'wallet_credit_amount' => 'decimal:2',
            'fx_rate_to_bdt' => 'decimal:8',
            'monthly_installment_bdt' => 'decimal:2',
            'annual_rate' => 'decimal:2',
            'disbursed_at' => 'datetime',
            'next_due_at' => 'datetime',
            'maturity_at' => 'datetime',
            'paid_at' => 'datetime',
            'closed_at' => 'datetime',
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

    public function installments(): HasMany
    {
        return $this->hasMany(LoanInstallment::class)->orderBy('installment_no');
    }

    public function repayments(): HasMany
    {
        return $this->hasMany(LoanRepayment::class)->latest();
    }
}
