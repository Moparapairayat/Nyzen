<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        if (! Schema::hasTable('user_notification_settings')) {
            return;
        }

        Schema::table('user_notification_settings', function (Blueprint $table): void {
            if (! Schema::hasColumn('user_notification_settings', 'login_alerts')) {
                $table->boolean('login_alerts')->default(true)->after('marketing_enabled');
            }
            if (! Schema::hasColumn('user_notification_settings', 'transaction_alerts')) {
                $table->boolean('transaction_alerts')->default(true)->after('login_alerts');
            }
            if (! Schema::hasColumn('user_notification_settings', 'promo_alerts')) {
                $table->boolean('promo_alerts')->default(false)->after('transaction_alerts');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (! Schema::hasTable('user_notification_settings')) {
            return;
        }

        Schema::table('user_notification_settings', function (Blueprint $table): void {
            foreach (['promo_alerts', 'transaction_alerts', 'login_alerts'] as $column) {
                if (Schema::hasColumn('user_notification_settings', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
