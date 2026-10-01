<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * When the customer last had their USDT address on screen: someone looking at it is probably
 * sending right now, so that address is checked every couple of minutes for a while.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->timestamp('last_viewed_at')->nullable()->after('last_checked_at')->index();
        });
    }

    public function down(): void
    {
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropColumn('last_viewed_at');
        });
    }
};
