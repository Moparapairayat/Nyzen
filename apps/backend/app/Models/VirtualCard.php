<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class VirtualCard extends Model
{
    protected $fillable = [
        'user_id',
        'wallet_id',
        'name',
        'holder_name',
        'provider',
        'kind',
        'provider_card_id',
        'provider_customer_id',
        'status',
        'currency',
        'balance',
        'last4',
        'valid_from',
        'valid_thru',
        'controls',
        'meta',
        'canceled_at',
    ];

    protected function casts(): array
    {
        return [
            'balance' => 'decimal:2',
            'controls' => 'array',
            'meta' => 'array',
            'canceled_at' => 'datetime',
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

    public function transactions(): HasMany
    {
        return $this->hasMany(VirtualCardTransaction::class);
    }
}
