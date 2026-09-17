<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SavingsPlanEvent extends Model
{
    protected $fillable = [
        'savings_plan_id',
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

    public function savingsPlan(): BelongsTo
    {
        return $this->belongsTo(SavingsPlan::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
