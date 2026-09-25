<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Loans, savings, investments, microfinance, remittance, donations and gift cards are not part of
 * the launch. Their tables and catalog rows go; the app shows these services as "coming soon".
 * When they come back they get fresh tables, so there is nothing to restore on the way down.
 */
return new class extends Migration
{
    /** Children before parents, so foreign keys never block a drop. */
    private const TABLES = [
        'loan_installments',
        'loan_repayments',
        'loans',
        'investment_position_events',
        'investment_positions',
        'savings_plan_events',
        'savings_plans',
        'remittance_status_logs',
        'remittance_quotes',
        'remittance_beneficiaries',
        'microfinance_payments',
        'donation_payments',
        'gift_card_orders',
    ];

    private const CATALOG_MODULES = ['loan', 'investment', 'savings', 'microfinance', 'remittance', 'donation', 'gift_card'];

    public function up(): void
    {
        Schema::disableForeignKeyConstraints();
        foreach (self::TABLES as $table) {
            Schema::dropIfExists($table);
        }
        Schema::enableForeignKeyConstraints();

        if (Schema::hasTable('service_catalog_items')) {
            DB::table('service_catalog_items')->whereIn('module', self::CATALOG_MODULES)->delete();
        }
    }

    public function down(): void
    {
        // Deliberately empty: these features will be rebuilt with new tables.
    }
};
