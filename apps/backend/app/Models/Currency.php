<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Currency extends Model
{
    protected $primaryKey = 'code';

    protected $keyType = 'string';

    public $incrementing = false;

    protected $fillable = [
        'code',
        'name',
        'symbol',
        'exponent',
        'is_active',
        'wallet_enabled',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'exponent' => 'integer',
            'is_active' => 'boolean',
            'wallet_enabled' => 'boolean',
            'sort_order' => 'integer',
        ];
    }
}
