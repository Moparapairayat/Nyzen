<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BenefitOfferUserState extends Model
{
    protected $fillable = [
        'user_id',
        'benefit_offer_id',
        'is_saved',
        'saved_at',
        'claimed_at',
        'claim_code',
        'redeem_count',
        'redeemed_at',
        'last_payment_reference',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'is_saved' => 'boolean',
            'saved_at' => 'datetime',
            'claimed_at' => 'datetime',
            'redeemed_at' => 'datetime',
            'redeem_count' => 'integer',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function offer(): BelongsTo
    {
        return $this->belongsTo(BenefitOffer::class, 'benefit_offer_id');
    }
}
