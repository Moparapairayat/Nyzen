<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Per-topic channels, quiet hours and smart alerts, kept together as one JSON document.
     */
    public function up(): void
    {
        if (! Schema::hasTable('user_notification_settings')
            || Schema::hasColumn('user_notification_settings', 'preferences')) {
            return;
        }

        Schema::table('user_notification_settings', function (Blueprint $table): void {
            $table->json('preferences')->nullable()->after('promo_alerts');
        });
    }

    public function down(): void
    {
        if (! Schema::hasTable('user_notification_settings')
            || ! Schema::hasColumn('user_notification_settings', 'preferences')) {
            return;
        }

        Schema::table('user_notification_settings', function (Blueprint $table): void {
            $table->dropColumn('preferences');
        });
    }
};
