<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BankBeneficiary extends Model
{
    protected $fillable = [
        'user_id',
        'beneficiary_name',
        'bank_name',
        'account_number',
        'account_number_encrypted',
        'account_number_hash',
        'account_number_last4',
        'bank_code',
        'swift_code',
        'country_code',
        'is_active',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
