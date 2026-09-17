<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class VirtualCardTransaction extends Model
{
    protected $fillable = [
        'virtual_card_id',
        'user_id',
        'transaction_id',
        'provider_ref',
        'type',
        'direction',
        'amount',
        'currency',
        'merchant',
        'note',
        'status',
        'meta',
        'posted_at',
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'meta' => 'array',
            'posted_at' => 'datetime',
        ];
    }

    public function card(): BelongsTo
    {
        return $this->belongsTo(VirtualCard::class, 'virtual_card_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
