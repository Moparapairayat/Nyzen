<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CryptoWallet extends Model
{
    protected $fillable = [
        'user_id',
        'provider',
        'provider_wallet_id',
        'status',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function balances(): HasMany
    {
        return $this->hasMany(CryptoBalance::class);
    }

    public function addresses(): HasMany
    {
        return $this->hasMany(CryptoAddress::class);
    }

    public function transactions(): HasMany
    {
        return $this->hasMany(CryptoTransaction::class);
    }
}
