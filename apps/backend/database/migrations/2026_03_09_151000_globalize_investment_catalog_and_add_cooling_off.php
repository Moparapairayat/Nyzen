<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $updates = [
            'invest_smart_reserve_3m' => [
                'subtitle' => 'Short-term capital-aware portfolio with scheduled returns.',
                'meta' => [
                    'country_code' => 'GLOBAL',
                    'cooling_off_hours' => 24,
                ],
            ],
            'invest_income_plus_6m' => [
                'subtitle' => 'Monthly income-oriented portfolio with scheduled distributions.',
                'meta' => [
                    'country_code' => 'GLOBAL',
                    'cooling_off_hours' => 24,
                ],
            ],
            'invest_growth_max_12m' => [
                'subtitle' => 'Longer-term allocation targeting stronger upside.',
                'meta' => [
                    'country_code' => 'GLOBAL',
                    'cooling_off_hours' => 24,
                ],
            ],
        ];

        $rows = DB::table('service_catalog_items')
            ->where('module', 'investment')
            ->where('category', 'plan')
            ->whereIn('code', array_keys($updates))
            ->get();

        foreach ($rows as $row) {
            $next = $updates[$row->code] ?? null;
            if (! $next) {
                continue;
            }

            $meta = json_decode((string) ($row->meta ?? '{}'), true);
            $meta = is_array($meta) ? $meta : [];
            $mergedMeta = array_merge($meta, $next['meta']);

            DB::table('service_catalog_items')
                ->where('id', $row->id)
                ->update([
                    'subtitle' => $next['subtitle'],
                    'meta' => json_encode($mergedMeta, JSON_UNESCAPED_UNICODE),
                    'updated_at' => now(),
                ]);
        }
    }

    public function down(): void
    {
        // No-op. Historical catalog wording should not be restored automatically.
    }
};
