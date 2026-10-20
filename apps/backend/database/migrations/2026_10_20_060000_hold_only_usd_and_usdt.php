<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Customers hold dollars and USDT only. Pounds and taka stay as currencies, for the payouts that
 * are paid in them (UK bank transfers; mobile wallets, banks and bills in Bangladesh), but are
 * no longer balances, so the admin panel's currency list says so too.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('currencies') && Schema::hasColumn('currencies', 'wallet_enabled')) {
            DB::table('currencies')->whereIn('code', ['GBP', 'BDT'])->update(['wallet_enabled' => false, 'updated_at' => now()]);
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('currencies') && Schema::hasColumn('currencies', 'wallet_enabled')) {
            DB::table('currencies')->whereIn('code', ['GBP', 'BDT'])->update(['wallet_enabled' => true, 'updated_at' => now()]);
        }
    }
};
