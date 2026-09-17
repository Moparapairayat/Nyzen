<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class UserAppPreference extends Model
{
    protected $fillable = [
        'user_id',
        'currency',
        'theme',
        'language',
        'statement_email',
        'statement_auto_send',
        'statement_last_sent_period',
        'balance_hidden',
        'haptics_enabled',
    ];

    protected function casts(): array
    {
        return [
            'balance_hidden' => 'boolean',
            'haptics_enabled' => 'boolean',
            'statement_auto_send' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
