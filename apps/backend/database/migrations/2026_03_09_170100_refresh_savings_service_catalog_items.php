<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'savings')
            ->delete();

        $rows = [
            [
                'module' => 'savings',
                'category' => 'partner',
                'code' => 'brac-bank',
                'title' => 'BRAC Bank DPS',
                'subtitle' => 'Bangladesh recurring deposit partner',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'badge' => 'Trusted DPS',
                    'description' => 'Flexible monthly deposits with steady annual returns and full Bangladesh partner support.',
                    'color' => '#10B981',
                    'min_amount_bdt' => 500,
                    'max_amount_bdt' => 50000,
                    'deposit_options' => [500, 1000, 2000, 5000, 10000, 20000],
                    'supported_tenures' => [6, 12, 24, 36, 60],
                    'rate_by_tenure' => [
                        '6' => 6.10,
                        '12' => 6.60,
                        '24' => 7.10,
                        '36' => 7.45,
                        '60' => 7.85,
                    ],
                    'grace_days' => 10,
                    'maturity_eta' => 'Payout on scheduled maturity date',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'savings',
                'category' => 'partner',
                'code' => 'city-bank',
                'title' => 'City Bank Monthly Saver',
                'subtitle' => 'Bangladesh recurring deposit partner',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'badge' => 'High Yield',
                    'description' => 'Higher return bands for longer commitments with wallet-linked auto debit support.',
                    'color' => '#4F46E5',
                    'min_amount_bdt' => 1000,
                    'max_amount_bdt' => 75000,
                    'deposit_options' => [1000, 2000, 3000, 5000, 10000, 25000],
                    'supported_tenures' => [12, 24, 36, 60],
                    'rate_by_tenure' => [
                        '12' => 6.85,
                        '24' => 7.25,
                        '36' => 7.60,
                        '60' => 8.00,
                    ],
                    'grace_days' => 10,
                    'maturity_eta' => 'Payout on scheduled maturity date',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'savings',
                'category' => 'partner',
                'code' => 'mutual-trust-bank',
                'title' => 'Mutual Trust Goal Saver',
                'subtitle' => 'Bangladesh recurring deposit partner',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'badge' => 'Goal Based',
                    'description' => 'Designed for medium-term savings goals with clear maturity projections.',
                    'color' => '#14B8A6',
                    'min_amount_bdt' => 500,
                    'max_amount_bdt' => 40000,
                    'deposit_options' => [500, 1000, 1500, 2500, 5000, 10000],
                    'supported_tenures' => [6, 12, 24, 36],
                    'rate_by_tenure' => [
                        '6' => 5.95,
                        '12' => 6.40,
                        '24' => 6.95,
                        '36' => 7.20,
                    ],
                    'grace_days' => 10,
                    'maturity_eta' => 'Payout on scheduled maturity date',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 3,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ];

        DB::table('service_catalog_items')->insert($rows);
    }

    public function down(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'savings')
            ->whereIn('code', ['brac-bank', 'city-bank', 'mutual-trust-bank'])
            ->delete();
    }
};
