<?php

namespace Database\Seeders;

use App\Models\Country;
use Illuminate\Database\Seeder;

class CountrySeeder extends Seeder
{
    public function run(): void
    {
        $now = now();
        $seedPath = database_path('seeders/data/countries.json');
        $countries = [];

        if (is_file($seedPath)) {
            $json = file_get_contents($seedPath);
            $decoded = json_decode($json ?: '[]', true);
            $countries = is_array($decoded) ? $decoded : [];
        }

        if ($countries === []) {
            $countries = [
                ['name' => 'Bangladesh', 'code' => 'BD', 'dial_code' => '+880', 'mobile_number_digit' => 11, 'sort_order' => 1],
                ['name' => 'United States', 'code' => 'US', 'dial_code' => '+1', 'mobile_number_digit' => 10, 'sort_order' => 2],
                ['name' => 'United Kingdom', 'code' => 'GB', 'dial_code' => '+44', 'mobile_number_digit' => 10, 'sort_order' => 3],
            ];
        }

        $payload = array_map(
            static fn (array $country): array => [
                'name' => (string) ($country['name'] ?? ''),
                'code' => strtoupper((string) ($country['code'] ?? '')),
                'dial_code' => (string) ($country['dial_code'] ?? ''),
                'mobile_number_digit' => isset($country['mobile_number_digit']) && $country['mobile_number_digit'] !== ''
                    ? (int) $country['mobile_number_digit']
                    : null,
                'sort_order' => (int) ($country['sort_order'] ?? 0),
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            $countries,
        );

        $payload = array_values(array_filter(
            $payload,
            static fn (array $country): bool => $country['name'] !== '' && preg_match('/^[A-Z]{2}$/', $country['code']) === 1 && $country['dial_code'] !== '',
        ));

        Country::query()->upsert(
            $payload,
            ['code'],
            ['name', 'dial_code', 'mobile_number_digit', 'is_active', 'sort_order', 'updated_at'],
        );
    }
}
