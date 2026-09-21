<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SavedBiller extends Model
{
    protected $guarded = [];

    protected $hidden = ['account_number_encrypted', 'account_number_hash'];

    protected function casts(): array
    {
        return [
            'last_amount' => 'decimal:2',
            'last_paid_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
