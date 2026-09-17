<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $rules = [
            'invest_smart_reserve_3m' => [
                'allow_early_exit' => true,
                'minimum_holding_days' => 7,
                'early_exit_fee_percent' => 0.75,
                'early_exit_min_fee_bdt' => 80,
            ],
            'invest_income_plus_6m' => [
                'allow_early_exit' => true,
                'minimum_holding_days' => 7,
                'early_exit_fee_percent' => 1.10,
                'early_exit_min_fee_bdt' => 100,
            ],
            'invest_growth_max_12m' => [
                'allow_early_exit' => true,
                'minimum_holding_days' => 10,
                'early_exit_fee_percent' => 1.50,
                'early_exit_min_fee_bdt' => 150,
            ],
        ];

        foreach ($rules as $code => $extraMeta) {
            $row = DB::table('service_catalog_items')
                ->where('module', 'investment')
                ->where('category', 'plan')
                ->where('code', $code)
                ->first();

            if (! $row) {
                continue;
            }

            $meta = json_decode((string) ($row->meta ?? '{}'), true);
            if (! is_array($meta)) {
                $meta = [];
            }

            DB::table('service_catalog_items')
                ->where('id', $row->id)
                ->update([
                    'meta' => json_encode(array_merge($meta, $extraMeta), JSON_UNESCAPED_UNICODE),
                    'updated_at' => now(),
                ]);
        }
    }

    public function down(): void
    {
        $keys = [
            'allow_early_exit',
            'minimum_holding_days',
            'early_exit_fee_percent',
            'early_exit_min_fee_bdt',
        ];

        $rows = DB::table('service_catalog_items')
            ->where('module', 'investment')
            ->where('category', 'plan')
            ->get();

        foreach ($rows as $row) {
            $meta = json_decode((string) ($row->meta ?? '{}'), true);
            if (! is_array($meta)) {
                $meta = [];
            }

            foreach ($keys as $key) {
                unset($meta[$key]);
            }

            DB::table('service_catalog_items')
                ->where('id', $row->id)
                ->update([
                    'meta' => json_encode($meta, JSON_UNESCAPED_UNICODE),
                    'updated_at' => now(),
                ]);
        }
    }
};
