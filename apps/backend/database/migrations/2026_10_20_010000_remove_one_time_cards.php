<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * One-time cards are gone: ZiiroPay's documentation offers only the reloadable Dollar Card. Every
 * card is now that one kind, so the column telling them apart goes, and so do the admin settings
 * that priced the one-time kind.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('virtual_cards', 'kind')) {
            Schema::table('virtual_cards', fn (Blueprint $table) => $table->dropColumn('kind'));
        }
        if (Schema::hasTable('admin_settings')) {
            DB::table('admin_settings')->where('key', 'like', 'services.cards.one_time.%')->delete();
        }
    }

    public function down(): void
    {
        if (! Schema::hasColumn('virtual_cards', 'kind')) {
            Schema::table('virtual_cards', fn (Blueprint $table) => $table->string('kind', 20)->default('reloadable')->after('provider'));
        }
    }
};
