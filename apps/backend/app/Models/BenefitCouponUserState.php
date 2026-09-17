<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class BenefitCouponUserState extends Model
{
    protected $fillable = [
        'user_id',
        'benefit_coupon_id',
        'is_saved',
        'saved_at',
        'redeem_count',
        'redeemed_at',
        'last_payment_reference',
        'last_discount_amount',
        'meta',
    ];

    protected function casts(): array
    {
        return [
            'is_saved' => 'boolean',
            'saved_at' => 'datetime',
            'redeemed_at' => 'datetime',
            'redeem_count' => 'integer',
            'last_discount_amount' => 'decimal:2',
            'meta' => 'array',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function coupon(): BelongsTo
    {
        return $this->belongsTo(BenefitCoupon::class, 'benefit_coupon_id');
    }
}
