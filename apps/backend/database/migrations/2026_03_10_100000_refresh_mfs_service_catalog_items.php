<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'mfs')
            ->where('category', 'provider')
            ->delete();

        $rows = [
            [
                'module' => 'mfs',
                'category' => 'provider',
                'code' => 'bkash',
                'title' => 'bKash',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#E11D48',
                    'icon' => 'phone-portrait-outline',
                    'wallet_types' => ['Personal', 'Agent', 'Merchant'],
                    'service_types' => [
                        'Send' => ['fixed_fee_bdt' => 5, 'percent_fee' => 0.8, 'min_amount' => 20, 'max_amount' => 25000, 'eta' => 'Processing within 10 minutes'],
                        'Cash Out' => ['fixed_fee_bdt' => 12, 'percent_fee' => 1.3, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 20 minutes'],
                        'Cash In' => ['fixed_fee_bdt' => 3, 'percent_fee' => 0.4, 'min_amount' => 20, 'max_amount' => 25000, 'eta' => 'Processing within 10 minutes'],
                    ],
                    'quick_amounts' => [100, 300, 500, 1000, 2000],
                    'field_hint' => 'Use the registered bKash number exactly as it appears on the recipient wallet.',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'mfs',
                'category' => 'provider',
                'code' => 'nagad',
                'title' => 'Nagad',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#F97316',
                    'icon' => 'wallet-outline',
                    'wallet_types' => ['Personal', 'Agent', 'Merchant'],
                    'service_types' => [
                        'Send' => ['fixed_fee_bdt' => 4, 'percent_fee' => 0.75, 'min_amount' => 20, 'max_amount' => 25000, 'eta' => 'Processing within 10 minutes'],
                        'Cash Out' => ['fixed_fee_bdt' => 10, 'percent_fee' => 1.2, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 20 minutes'],
                        'Cash In' => ['fixed_fee_bdt' => 3, 'percent_fee' => 0.35, 'min_amount' => 20, 'max_amount' => 25000, 'eta' => 'Processing within 10 minutes'],
                    ],
                    'quick_amounts' => [100, 300, 700, 1200, 2000],
                    'field_hint' => 'Enter the active Nagad account number that will receive the transfer.',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'mfs',
                'category' => 'provider',
                'code' => 'rocket',
                'title' => 'Rocket',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#7C3AED',
                    'icon' => 'rocket-outline',
                    'wallet_types' => ['Personal', 'Agent', 'Merchant'],
                    'service_types' => [
                        'Send' => ['fixed_fee_bdt' => 5, 'percent_fee' => 0.85, 'min_amount' => 20, 'max_amount' => 20000, 'eta' => 'Processing within 15 minutes'],
                        'Cash Out' => ['fixed_fee_bdt' => 13, 'percent_fee' => 1.35, 'min_amount' => 50, 'max_amount' => 20000, 'eta' => 'Processing within 25 minutes'],
                        'Cash In' => ['fixed_fee_bdt' => 3, 'percent_fee' => 0.4, 'min_amount' => 20, 'max_amount' => 20000, 'eta' => 'Processing within 15 minutes'],
                    ],
                    'quick_amounts' => [100, 500, 1000, 1500, 2500],
                    'field_hint' => 'Use the Rocket account number linked to the recipient wallet profile.',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 3,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'mfs',
                'category' => 'provider',
                'code' => 'upay',
                'title' => 'Upay',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#0EA5E9',
                    'icon' => 'cash-outline',
                    'wallet_types' => ['Personal', 'Agent', 'Merchant'],
                    'service_types' => [
                        'Send' => ['fixed_fee_bdt' => 4, 'percent_fee' => 0.7, 'min_amount' => 20, 'max_amount' => 15000, 'eta' => 'Processing within 15 minutes'],
                        'Cash Out' => ['fixed_fee_bdt' => 11, 'percent_fee' => 1.15, 'min_amount' => 50, 'max_amount' => 15000, 'eta' => 'Processing within 25 minutes'],
                        'Cash In' => ['fixed_fee_bdt' => 3, 'percent_fee' => 0.35, 'min_amount' => 20, 'max_amount' => 15000, 'eta' => 'Processing within 15 minutes'],
                    ],
                    'quick_amounts' => [100, 300, 500, 1000, 1500],
                    'field_hint' => 'Enter the Upay wallet number exactly as registered by the recipient.',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 4,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ];

        DB::table('service_catalog_items')->insert($rows);
    }

    public function down(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'mfs')
            ->where('category', 'provider')
            ->delete();
    }
};
