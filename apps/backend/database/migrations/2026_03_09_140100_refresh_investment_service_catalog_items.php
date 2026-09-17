<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $rows = [
            [
                'module' => 'investment',
                'category' => 'plan',
                'code' => 'invest_smart_reserve_3m',
                'title' => 'Smart Reserve',
                'subtitle' => 'Short-term capital-aware portfolio with scheduled returns.',
                'meta' => json_encode([
                    'badge' => 'Low Risk',
                    'description' => 'A conservative 3-month allocation designed to preserve capital while targeting steady growth.',
                    'risk_level' => 'conservative',
                    'country_code' => 'GLOBAL',
                    'tenure_months' => 3,
                    'expected_apy' => 9.25,
                    'min_amount_bdt' => 5000,
                    'max_amount_bdt' => 150000,
                    'payout_frequency' => 'maturity',
                    'platform_fee_percent' => 0.35,
                    'capital_protection' => 'Managed portfolio with maturity payout',
                    'cooling_off_hours' => 24,
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'investment',
                'category' => 'plan',
                'code' => 'invest_income_plus_6m',
                'title' => 'Income Plus',
                'subtitle' => 'Monthly income-oriented portfolio with scheduled distributions.',
                'meta' => json_encode([
                    'badge' => 'Monthly Payout',
                    'description' => 'Built for users who want monthly profit distributions without leaving the NyZen wallet ecosystem.',
                    'risk_level' => 'balanced',
                    'country_code' => 'GLOBAL',
                    'tenure_months' => 6,
                    'expected_apy' => 11.80,
                    'min_amount_bdt' => 10000,
                    'max_amount_bdt' => 250000,
                    'payout_frequency' => 'monthly',
                    'platform_fee_percent' => 0.45,
                    'capital_protection' => 'Monthly payout plan with maturity principal release',
                    'cooling_off_hours' => 24,
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'investment',
                'category' => 'plan',
                'code' => 'invest_growth_max_12m',
                'title' => 'Growth Max',
                'subtitle' => 'Longer-term allocation targeting stronger upside.',
                'meta' => json_encode([
                    'badge' => 'Long Term',
                    'description' => 'A 12-month growth portfolio for users comfortable locking funds longer for a higher projected return.',
                    'risk_level' => 'growth',
                    'country_code' => 'GLOBAL',
                    'tenure_months' => 12,
                    'expected_apy' => 14.40,
                    'min_amount_bdt' => 25000,
                    'max_amount_bdt' => 500000,
                    'payout_frequency' => 'maturity',
                    'platform_fee_percent' => 0.55,
                    'capital_protection' => 'Long-term maturity payout structure',
                    'cooling_off_hours' => 24,
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 3,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ];

        DB::table('service_catalog_items')
            ->where('module', 'investment')
            ->where('category', 'plan')
            ->delete();

        DB::table('service_catalog_items')->insert($rows);
    }

    public function down(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'investment')
            ->whereIn('code', [
                'invest_smart_reserve_3m',
                'invest_income_plus_6m',
                'invest_growth_max_12m',
            ])
            ->delete();

        DB::table('service_catalog_items')->insert([
            [
                'module' => 'investment',
                'category' => 'plan',
                'code' => 'inv-1',
                'title' => 'Stable Growth',
                'subtitle' => null,
                'meta' => json_encode(['min_amount' => 50, 'apy' => 6.2], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'investment',
                'category' => 'plan',
                'code' => 'inv-2',
                'title' => 'Balanced Income',
                'subtitle' => null,
                'meta' => json_encode(['min_amount' => 100, 'apy' => 8.1], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
    }
};
