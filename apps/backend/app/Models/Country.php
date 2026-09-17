<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Country extends Model
{
    protected $fillable = [
        'name',
        'code',
        'dial_code',
        'mobile_number_digit',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'mobile_number_digit' => 'integer',
            'is_active' => 'boolean',
            'sort_order' => 'integer',
        ];
    }
}
