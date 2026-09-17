<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class RegistrationSuccessSetting extends Model
{
    protected $fillable = [
        'title',
        'subtitle',
        'kyc_required',
        'next_steps',
    ];

    protected function casts(): array
    {
        return [
            'kyc_required' => 'boolean',
        ];
    }

    public static function current(): self
    {
        $setting = static::query()->orderBy('id')->first();
        if ($setting) {
            return $setting;
        }

        return static::query()->create([
            'title' => 'Account Created',
            'subtitle' => 'Your NyZen account is ready to use.',
            'kyc_required' => true,
            'next_steps' => implode("\n", [
                'Sign in to your new account',
                'Complete KYC verification',
                'Add funds and start transacting securely',
            ]),
        ]);
    }

    /**
     * @return array<int, string>
     */
    public function nextStepsArray(): array
    {
        $rows = preg_split('/\r\n|\r|\n/', (string) ($this->next_steps ?? '')) ?: [];

        return collect($rows)
            ->map(static fn ($row) => trim((string) $row))
            ->filter(static fn ($row) => $row !== '')
            ->values()
            ->all();
    }
}
