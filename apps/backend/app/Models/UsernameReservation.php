<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class UsernameReservation extends Model
{
    protected $fillable = [
        'username',
        'reason',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'is_active' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::saving(function (UsernameReservation $reservation): void {
            $reservation->username = strtolower(ltrim(trim((string) $reservation->username), '@'));
        });
    }
}
