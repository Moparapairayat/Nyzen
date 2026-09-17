<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class UsernamePolicy extends Model
{
    protected $fillable = [
        'min_length',
        'max_length',
    ];

    protected function casts(): array
    {
        return [
            'min_length' => 'integer',
            'max_length' => 'integer',
        ];
    }

    public static function current(): self
    {
        $policy = static::query()->orderBy('id')->first();
        if ($policy) {
            return $policy;
        }

        return static::query()->create([
            'min_length' => 3,
            'max_length' => 20,
        ]);
    }

    protected static function booted(): void
    {
        static::saving(function (UsernamePolicy $policy): void {
            $min = (int) $policy->min_length;
            $max = (int) $policy->max_length;

            if ($min < 3) {
                $min = 3;
            }
            if ($min > 20) {
                $min = 20;
            }
            if ($max < $min) {
                $max = $min;
            }
            if ($max > 30) {
                $max = 30;
            }

            $policy->min_length = $min;
            $policy->max_length = $max;
        });
    }
}
