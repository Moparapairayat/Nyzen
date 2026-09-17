<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class RemittanceStatusLog extends Model
{
    protected $fillable = [
        'transaction_id',
        'code',
        'label',
        'description',
        'state',
        'sort_order',
        'actor',
        'happened_at',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'sort_order' => 'integer',
            'happened_at' => 'datetime',
            'meta' => 'array',
        ];
    }

    public function transaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class);
    }
}
