<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'loan')
            ->where('category', 'offer')
            ->delete();

        DB::table('service_catalog_items')->insert([
            [
                'module' => 'loan',
                'category' => 'offer',
                'code' => 'loan_salary_advance_3m',
                'title' => 'Salary Advance',
                'subtitle' => 'Short-term support for salaried users in Bangladesh.',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'product_code' => 'salary_advance',
                    'amount' => 10000,
                    'min_amount' => 5000,
                    'max_amount' => 10000,
                    'tenure_months' => 3,
                    'interest_rate' => 1.8,
                    'service_fee_bdt' => 180,
                    'recommended' => true,
                    'min_score' => 640,
                    'purpose' => 'Salary advance',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'loan',
                'category' => 'offer',
                'code' => 'loan_instant_cash_6m',
                'title' => 'Instant Cash',
                'subtitle' => 'General cash support with balanced monthly installments.',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'product_code' => 'instant_cash',
                    'amount' => 20000,
                    'min_amount' => 10000,
                    'max_amount' => 20000,
                    'tenure_months' => 6,
                    'interest_rate' => 2.1,
                    'service_fee_bdt' => 420,
                    'recommended' => true,
                    'min_score' => 690,
                    'purpose' => 'General purpose',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'loan',
                'category' => 'offer',
                'code' => 'loan_flexi_support_9m',
                'title' => 'Flexi Support',
                'subtitle' => 'Longer repayment window for larger Bangladesh-only disbursements.',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'product_code' => 'flexi_support',
                    'amount' => 35000,
                    'min_amount' => 15000,
                    'max_amount' => 35000,
                    'tenure_months' => 9,
                    'interest_rate' => 2.35,
                    'service_fee_bdt' => 780,
                    'recommended' => false,
                    'min_score' => 750,
                    'purpose' => 'Family support',
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 3,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
    }

    public function down(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'loan')
            ->where('category', 'offer')
            ->whereIn('code', [
                'loan_salary_advance_3m',
                'loan_instant_cash_6m',
                'loan_flexi_support_9m',
            ])
            ->delete();
    }
};
