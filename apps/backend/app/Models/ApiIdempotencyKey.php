<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ApiIdempotencyKey extends Model
{
    protected $fillable = [
        'user_id',
        'idempotency_key',
        'endpoint',
        'request_hash',
        'status_code',
        'response_body',
        'is_completed',
        'expires_at',
    ];

    protected function casts(): array
    {
        return [
            'status_code' => 'integer',
            'is_completed' => 'boolean',
            'expires_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
