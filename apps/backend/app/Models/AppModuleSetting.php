<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class AppModuleSetting extends Model
{
    protected $fillable = [
        'maintenance_mode',
        'wallet_enabled',
        'transfer_enabled',
        'payment_enabled',
        'bill_pay_enabled',
        'request_money_enabled',
        'bank_transfer_enabled',
        'benefits_enabled',
        'airtime_enabled',
    ];

    protected function casts(): array
    {
        return [
            'maintenance_mode' => 'boolean',
            'wallet_enabled' => 'boolean',
            'transfer_enabled' => 'boolean',
            'payment_enabled' => 'boolean',
            'bill_pay_enabled' => 'boolean',
            'request_money_enabled' => 'boolean',
            'bank_transfer_enabled' => 'boolean',
            'benefits_enabled' => 'boolean',
            'airtime_enabled' => 'boolean',
        ];
    }

    public static function current(): self
    {
        $setting = static::query()->orderBy('id')->first();

        if ($setting) {
            return $setting;
        }

        // Reload so the column defaults (modules on, maintenance off) are
        // present; a bare create() leaves them null and would lock the app.
        return static::query()->create()->refresh();
    }
}
