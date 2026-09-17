<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'microfinance')
            ->where('category', 'provider')
            ->delete();

        $rows = [
            [
                'module' => 'microfinance',
                'category' => 'provider',
                'code' => 'brac-mf',
                'title' => 'BRAC Microfinance',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#16A34A',
                    'account_label' => 'Member ID',
                    'account_placeholder' => 'Enter BRAC member ID',
                    'mobile_label' => 'Registered Mobile Number',
                    'branch_label' => 'Branch / Area Office',
                    'field_hint' => 'Use the active BRAC member ID linked to the borrower profile.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 15,
                    'settlement_eta' => 'Processing within 45 minutes',
                    'payment_types' => ['Loan Installment', 'Savings Deposit', 'Insurance Premium'],
                    'quick_amounts' => [500, 1000, 2000, 5000],
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'microfinance',
                'category' => 'provider',
                'code' => 'asa',
                'title' => 'ASA Bangladesh',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#2563EB',
                    'account_label' => 'Borrower ID',
                    'account_placeholder' => 'Enter ASA borrower ID',
                    'mobile_label' => 'Registered Mobile Number',
                    'branch_label' => 'Branch Name',
                    'field_hint' => 'Use the borrower ID printed on the ASA loan collection slip.',
                    'min_amount' => 100,
                    'max_amount' => 60000,
                    'fee_bdt' => 12,
                    'settlement_eta' => 'Processing within 45 minutes',
                    'payment_types' => ['Loan Installment', 'Savings Deposit'],
                    'quick_amounts' => [500, 1200, 2500, 5000],
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'microfinance',
                'category' => 'provider',
                'code' => 'buro-bangladesh',
                'title' => 'BURO Bangladesh',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#7C3AED',
                    'account_label' => 'Client ID',
                    'account_placeholder' => 'Enter BURO client ID',
                    'mobile_label' => 'Registered Mobile Number',
                    'branch_label' => 'Unit / Branch',
                    'field_hint' => 'Enter the client ID used by BURO branch collection operations.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 15,
                    'settlement_eta' => 'Processing within 60 minutes',
                    'payment_types' => ['Loan Installment', 'Savings Deposit', 'DPS Deposit'],
                    'quick_amounts' => [500, 1500, 3000, 6000],
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 3,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'microfinance',
                'category' => 'provider',
                'code' => 'tmss',
                'title' => 'TMSS Microfinance',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#F97316',
                    'account_label' => 'Member ID',
                    'account_placeholder' => 'Enter TMSS member ID',
                    'mobile_label' => 'Registered Mobile Number',
                    'branch_label' => 'Branch / Center',
                    'field_hint' => 'Use the member ID associated with the TMSS collection center.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 18,
                    'settlement_eta' => 'Processing within 60 minutes',
                    'payment_types' => ['Loan Installment', 'Savings Deposit', 'Membership Fee'],
                    'quick_amounts' => [500, 1000, 2500, 4000],
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 4,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'microfinance',
                'category' => 'provider',
                'code' => 'jcf',
                'title' => 'Jagorani Chakra Foundation',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#DC2626',
                    'account_label' => 'Client ID',
                    'account_placeholder' => 'Enter JCF client ID',
                    'mobile_label' => 'Registered Mobile Number',
                    'branch_label' => 'Project Office',
                    'field_hint' => 'Enter the active JCF client ID exactly as registered with the field office.',
                    'min_amount' => 100,
                    'max_amount' => 40000,
                    'fee_bdt' => 12,
                    'settlement_eta' => 'Processing within 60 minutes',
                    'payment_types' => ['Loan Installment', 'Savings Deposit'],
                    'quick_amounts' => [500, 1000, 2000, 4000],
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 5,
                'created_at' => now(),
                'updated_at' => now(),
            ],
            [
                'module' => 'microfinance',
                'category' => 'provider',
                'code' => 'grameen',
                'title' => 'Grameen Finance Services',
                'subtitle' => 'Bangladesh',
                'meta' => json_encode([
                    'country_code' => 'BD',
                    'currency' => 'BDT',
                    'location' => 'Bangladesh',
                    'color' => '#0891B2',
                    'account_label' => 'Borrower ID',
                    'account_placeholder' => 'Enter borrower ID',
                    'mobile_label' => 'Registered Mobile Number',
                    'branch_label' => 'Branch / Center',
                    'field_hint' => 'Enter the borrower identifier used for weekly collection settlement.',
                    'min_amount' => 100,
                    'max_amount' => 40000,
                    'fee_bdt' => 10,
                    'settlement_eta' => 'Processing within 45 minutes',
                    'payment_types' => ['Loan Installment', 'Savings Deposit'],
                    'quick_amounts' => [500, 800, 1500, 3000],
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 6,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ];

        DB::table('service_catalog_items')->insert($rows);
    }

    public function down(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'microfinance')
            ->where('category', 'provider')
            ->delete();

        DB::table('service_catalog_items')->insert([
            [
                'module' => 'microfinance',
                'category' => 'provider',
                'code' => 'mf-1',
                'title' => 'Community Microfinance',
                'subtitle' => null,
                'meta' => json_encode([
                    'min_amount' => 10,
                    'max_amount' => 5000,
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => now(),
                'updated_at' => now(),
            ],
        ]);
    }
};
