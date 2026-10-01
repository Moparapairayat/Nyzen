<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * A customer can now have more than one USDT address: the one shown today, and older ones that
 * are no longer shown but still watched, so money someone sends to an old address is never lost.
 * Each address remembers who made it, since only StroWallet can tell what arrived on its own.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            // The foreign key needs an index of its own once the unique one goes.
            $table->index('user_id', 'usdt_deposit_addresses_user_id_index');
        });
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropUnique('usdt_deposit_addresses_user_id_unique');
            $table->string('provider', 20)->default('ziiropay')->after('network');
            $table->timestamp('retired_at')->nullable()->after('last_viewed_at');
        });

        // Every address made before this change came from StroWallet itself.
        DB::table('usdt_deposit_addresses')->update(['provider' => 'strowallet']);
    }

    public function down(): void
    {
        DB::table('usdt_deposit_addresses')->whereNotNull('retired_at')->delete();
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropColumn(['provider', 'retired_at']);
            $table->unique('user_id', 'usdt_deposit_addresses_user_id_unique');
        });
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropIndex('usdt_deposit_addresses_user_id_index');
        });
    }
};
