<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * @property int $id
 * @property string $reference
 * @property string $type
 * @property string|null $idempotency_key
 * @property int|null $user_id
 * @property array<string, mixed>|null $meta
 */
class JournalEntry extends Model
{
    protected $fillable = [
        'reference',
        'type',
        'idempotency_key',
        'user_id',
        'description',
        'meta',
        'posted_at',
    ];

    protected function casts(): array
    {
        return [
            'meta' => 'array',
            'posted_at' => 'datetime',
        ];
    }

    public function postings(): HasMany
    {
        return $this->hasMany(Posting::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
