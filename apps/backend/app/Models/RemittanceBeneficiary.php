<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RemittanceBeneficiary extends Model
{
    protected $fillable = [
        'user_id',
        'nickname',
        'recipient_name',
        'recipient_phone',
        'recipient_address',
        'corridor_id',
        'corridor_name',
        'corridor_country',
        'corridor_country_code',
        'delivery_method',
        'payout_currency',
        'payout_account',
        'payout_provider',
        'purpose',
        'is_active',
        'is_favorite',
        'last_used_at',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'is_favorite' => 'boolean',
            'last_used_at' => 'datetime',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
