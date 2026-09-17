<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CryptoBalance extends Model
{
    protected $fillable = [
        'crypto_wallet_id',
        'asset_symbol',
        'available',
        'locked',
        'average_buy_price_usd',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'available' => 'decimal:8',
            'locked' => 'decimal:8',
            'average_buy_price_usd' => 'decimal:8',
            'meta' => 'array',
        ];
    }

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(CryptoWallet::class, 'crypto_wallet_id');
    }
}
