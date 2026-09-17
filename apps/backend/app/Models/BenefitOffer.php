<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class BenefitOffer extends Model
{
    protected $fillable = [
        'title',
        'merchant_name',
        'discount',
        'discount_text',
        'description',
        'color',
        'image_url',
        'badge',
        'category',
        'reward_text',
        'channel',
        'terms',
        'merchant_identifier',
        'merchant_phone',
        'min_spend_amount',
        'min_spend_currency',
        'discount_type',
        'max_discount',
        'offer_code',
        'is_featured',
        'usage_limit_per_user',
        'redemption_count',
        'claim_required',
        'starts_at',
        'ends_at',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'discount' => 'decimal:2',
            'min_spend_amount' => 'decimal:2',
            'max_discount' => 'decimal:2',
            'starts_at' => 'datetime',
            'ends_at' => 'datetime',
            'is_active' => 'boolean',
            'is_featured' => 'boolean',
            'claim_required' => 'boolean',
            'sort_order' => 'integer',
            'usage_limit_per_user' => 'integer',
            'redemption_count' => 'integer',
        ];
    }

    public function userStates(): HasMany
    {
        return $this->hasMany(BenefitOfferUserState::class);
    }

    public function isAvailable(): bool
    {
        if (! $this->is_active) {
            return false;
        }

        $now = now();
        if ($this->starts_at && $this->starts_at->isFuture()) {
            return false;
        }

        if ($this->ends_at && $this->ends_at->isPast()) {
            return false;
        }

        return true;
    }
}
