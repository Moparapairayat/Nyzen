<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CryptoTransaction extends Model
{
    protected $fillable = [
        'user_id',
        'crypto_wallet_id',
        'reference',
        'type',
        'direction',
        'asset_symbol',
        'network',
        'crypto_amount',
        'crypto_fee',
        'fiat_amount',
        'fiat_fee',
        'fiat_currency',
        'status',
        'provider',
        'provider_reference',
        'tx_hash',
        'source_address',
        'destination_address',
        'description',
        'meta',
        'processed_at',
    ];

    protected function casts(): array
    {
        return [
            'crypto_amount' => 'decimal:8',
            'crypto_fee' => 'decimal:8',
            'fiat_amount' => 'decimal:8',
            'fiat_fee' => 'decimal:8',
            'meta' => 'array',
            'processed_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function wallet(): BelongsTo
    {
        return $this->belongsTo(CryptoWallet::class, 'crypto_wallet_id');
    }
}
