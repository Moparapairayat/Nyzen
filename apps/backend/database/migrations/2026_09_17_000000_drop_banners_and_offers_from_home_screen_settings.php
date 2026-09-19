<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The Home banner carousel and the Home "Payment Offers" section were removed
 * from the app, so their configuration columns go too. Offers shown in
 * My Offers live in benefit_offers and are unaffected.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['banners', 'offers'] as $column) {
            if (Schema::hasColumn('home_screen_settings', $column)) {
                Schema::table('home_screen_settings', function (Blueprint $table) use ($column): void {
                    $table->dropColumn($column);
                });
            }
        }
    }

    public function down(): void
    {
        Schema::table('home_screen_settings', function (Blueprint $table): void {
            if (! Schema::hasColumn('home_screen_settings', 'banners')) {
                $table->json('banners')->nullable();
            }
            if (! Schema::hasColumn('home_screen_settings', 'offers')) {
                $table->json('offers')->nullable();
            }
        });
    }
};
