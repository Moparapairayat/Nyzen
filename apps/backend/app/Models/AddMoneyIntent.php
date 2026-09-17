<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AddMoneyIntent extends Model
{
    protected $fillable = [
        'intent_id',
        'user_id',
        'method_code',
        'amount',
        'currency',
        'status',
        'provider_reference',
        'note',
        'meta',
        'confirmed_at',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'meta' => 'array',
            'confirmed_at' => 'datetime',
            'expires_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
