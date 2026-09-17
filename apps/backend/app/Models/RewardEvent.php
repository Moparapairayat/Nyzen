<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RewardEvent extends Model
{
    protected $fillable = [
        'user_id',
        'transaction_id',
        'event_type',
        'source_type',
        'source_reference',
        'title',
        'subtitle',
        'points',
        'remaining_points',
        'status',
        'expires_at',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'points' => 'integer',
            'remaining_points' => 'integer',
            'expires_at' => 'datetime',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function transaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class);
    }
}
