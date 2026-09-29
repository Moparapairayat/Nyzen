<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Dodo Payments is no longer used for adding money (a crypto gateway replaces card top-ups), so
 * its settings, keys included, leave the database.
 */
return new class extends Migration
{
    private const COLUMNS = [
        'dodo_enabled', 'dodo_api_key', 'dodo_publishable_key', 'dodo_webhook_secret', 'dodo_use_native_sdk',
        'dodo_environment', 'dodo_base_url', 'dodo_timeout_seconds', 'dodo_add_money_product_id', 'dodo_payment_methods',
    ];

    public function up(): void
    {
        $present = array_values(array_filter(self::COLUMNS, fn (string $column) => Schema::hasColumn('provider_settings', $column)));
        if ($present !== []) {
            Schema::table('provider_settings', fn (Blueprint $table) => $table->dropColumn($present));
        }
    }

    public function down(): void
    {
        Schema::table('provider_settings', function (Blueprint $table): void {
            $table->boolean('dodo_enabled')->default(true);
            $table->text('dodo_api_key')->nullable();
            $table->string('dodo_publishable_key', 255)->nullable();
            $table->string('dodo_webhook_secret', 255)->nullable();
            $table->boolean('dodo_use_native_sdk')->default(false);
            $table->string('dodo_environment', 40)->default('live_mode');
            $table->string('dodo_base_url', 255)->default('https://live.dodopayments.com');
            $table->unsignedSmallInteger('dodo_timeout_seconds')->default(25);
            $table->string('dodo_add_money_product_id', 120)->nullable();
            $table->string('dodo_payment_methods', 255)->default('credit,debit');
        });
    }
};
