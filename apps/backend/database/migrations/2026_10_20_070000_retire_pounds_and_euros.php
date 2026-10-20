<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Pounds and euros are gone: nobody holds them and nothing is paid out in them (bank transfers,
 * mobile wallets and bills are in Bangladesh only). The rows stay for the history that names
 * them, turned off.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('currencies')) {
            DB::table('currencies')->whereIn('code', ['GBP', 'EUR'])->update(['is_active' => false, 'wallet_enabled' => false, 'updated_at' => now()]);
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('currencies')) {
            DB::table('currencies')->whereIn('code', ['GBP', 'EUR'])->update(['is_active' => true, 'updated_at' => now()]);
        }
    }
};
