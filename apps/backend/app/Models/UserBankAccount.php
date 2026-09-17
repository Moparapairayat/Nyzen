<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserBankAccount extends Model
{
    protected $fillable = [
        'user_id',
        'account_name',
        'bank_name',
        'account_number',
        'account_number_encrypted',
        'account_number_hash',
        'account_number_last4',
        'routing_number',
        'iban',
        'swift_code',
        'currency',
        'status',
        'is_default',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'is_default' => 'boolean',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
