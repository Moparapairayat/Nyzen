<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class TransactionPinPolicy extends Model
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
            'min_length' => 6,
            'max_length' => 6,
        ]);
    }

    protected static function booted(): void
    {
        static::saving(function (TransactionPinPolicy $policy): void {
            $min = (int) $policy->min_length;
            $max = (int) $policy->max_length;

            if ($min < 4) {
                $min = 4;
            }
            if ($min > 10) {
                $min = 10;
            }
            if ($max < $min) {
                $max = $min;
            }
            if ($max > 12) {
                $max = 12;
            }

            $policy->min_length = $min;
            $policy->max_length = $max;
        });
    }
}
