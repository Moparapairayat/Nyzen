<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserPrivacyPreference extends Model
{
    protected $fillable = [
        'user_id',
        'data_sharing_enabled',
        'analytics_enabled',
        'personalized_ads_enabled',
        'last_data_export_requested_at',
    ];

    protected function casts(): array
    {
        return [
            'data_sharing_enabled' => 'boolean',
            'analytics_enabled' => 'boolean',
            'personalized_ads_enabled' => 'boolean',
            'last_data_export_requested_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
