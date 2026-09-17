<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $tableName = 'provider_settings';

        $addColumn = static function (string $column, callable $definition) use ($tableName): void {
            if (! Schema::hasColumn($tableName, $column)) {
                Schema::table($tableName, function (Blueprint $table) use ($definition): void {
                    $definition($table);
                });
            }
        };

        // Resend
        $addColumn('resend_enabled', fn (Blueprint $table) => $table->boolean('resend_enabled')->default(true)->after('didit_timeout_seconds'));
        $addColumn('resend_api_key', fn (Blueprint $table) => $table->text('resend_api_key')->nullable()->after('resend_enabled'));
        $addColumn('resend_from', fn (Blueprint $table) => $table->string('resend_from', 255)->nullable()->after('resend_api_key'));
        $addColumn('resend_url', fn (Blueprint $table) => $table->string('resend_url', 255)->default('https://api.resend.com/emails')->after('resend_from'));

        // bKash
        $addColumn('bkash_enabled', fn (Blueprint $table) => $table->boolean('bkash_enabled')->default(true)->after('resend_url'));
        $addColumn('bkash_base_url', fn (Blueprint $table) => $table->string('bkash_base_url', 255)->nullable()->after('bkash_enabled'));
        $addColumn('bkash_username', fn (Blueprint $table) => $table->string('bkash_username', 255)->nullable()->after('bkash_base_url'));
        $addColumn('bkash_password', fn (Blueprint $table) => $table->string('bkash_password', 255)->nullable()->after('bkash_username'));
        $addColumn('bkash_app_key', fn (Blueprint $table) => $table->string('bkash_app_key', 255)->nullable()->after('bkash_password'));
        $addColumn('bkash_app_secret', fn (Blueprint $table) => $table->string('bkash_app_secret', 255)->nullable()->after('bkash_app_key'));
        $addColumn('bkash_timeout_seconds', fn (Blueprint $table) => $table->unsignedSmallInteger('bkash_timeout_seconds')->default(25)->after('bkash_app_secret'));

        // Dodo Payments
        $addColumn('dodo_enabled', fn (Blueprint $table) => $table->boolean('dodo_enabled')->default(true)->after('bkash_timeout_seconds'));
        $addColumn('dodo_api_key', fn (Blueprint $table) => $table->text('dodo_api_key')->nullable()->after('dodo_enabled'));
        $addColumn('dodo_publishable_key', fn (Blueprint $table) => $table->string('dodo_publishable_key', 255)->nullable()->after('dodo_api_key'));
        $addColumn('dodo_webhook_secret', fn (Blueprint $table) => $table->string('dodo_webhook_secret', 255)->nullable()->after('dodo_publishable_key'));
        $addColumn('dodo_use_native_sdk', fn (Blueprint $table) => $table->boolean('dodo_use_native_sdk')->default(false)->after('dodo_webhook_secret'));
        $addColumn('dodo_environment', fn (Blueprint $table) => $table->string('dodo_environment', 40)->default('live_mode')->after('dodo_use_native_sdk'));
        $addColumn('dodo_base_url', fn (Blueprint $table) => $table->string('dodo_base_url', 255)->default('https://live.dodopayments.com')->after('dodo_environment'));
        $addColumn('dodo_timeout_seconds', fn (Blueprint $table) => $table->unsignedSmallInteger('dodo_timeout_seconds')->default(25)->after('dodo_base_url'));
        $addColumn('dodo_add_money_product_id', fn (Blueprint $table) => $table->string('dodo_add_money_product_id', 120)->nullable()->after('dodo_timeout_seconds'));
        $addColumn('dodo_payment_methods', fn (Blueprint $table) => $table->string('dodo_payment_methods', 255)->default('credit,debit')->after('dodo_add_money_product_id'));

        // Reloadly Airtime
        $addColumn('reloadly_enabled', fn (Blueprint $table) => $table->boolean('reloadly_enabled')->default(true)->after('dodo_payment_methods'));
        $addColumn('reloadly_client_id', fn (Blueprint $table) => $table->string('reloadly_client_id', 255)->nullable()->after('reloadly_enabled'));
        $addColumn('reloadly_client_secret', fn (Blueprint $table) => $table->string('reloadly_client_secret', 255)->nullable()->after('reloadly_client_id'));
        $addColumn('reloadly_environment', fn (Blueprint $table) => $table->string('reloadly_environment', 20)->default('sandbox')->after('reloadly_client_secret'));
        $addColumn('reloadly_auth_url', fn (Blueprint $table) => $table->string('reloadly_auth_url', 255)->default('https://auth.reloadly.com/oauth/token')->after('reloadly_environment'));
        $addColumn('reloadly_base_url', fn (Blueprint $table) => $table->string('reloadly_base_url', 255)->default('https://topups-sandbox.reloadly.com')->after('reloadly_auth_url'));
        $addColumn('reloadly_audience', fn (Blueprint $table) => $table->string('reloadly_audience', 255)->default('https://topups-sandbox.reloadly.com')->after('reloadly_base_url'));
        $addColumn('reloadly_timeout_seconds', fn (Blueprint $table) => $table->unsignedSmallInteger('reloadly_timeout_seconds')->default(20)->after('reloadly_audience'));
        $addColumn('reloadly_sender_country_code', fn (Blueprint $table) => $table->string('reloadly_sender_country_code', 5)->nullable()->after('reloadly_timeout_seconds'));
        $addColumn('reloadly_sender_phone', fn (Blueprint $table) => $table->string('reloadly_sender_phone', 40)->nullable()->after('reloadly_sender_country_code'));

        // Reloadly Gift Cards
        $addColumn('reloadly_giftcards_enabled', fn (Blueprint $table) => $table->boolean('reloadly_giftcards_enabled')->default(true)->after('reloadly_sender_phone'));
        $addColumn('reloadly_giftcards_client_id', fn (Blueprint $table) => $table->string('reloadly_giftcards_client_id', 255)->nullable()->after('reloadly_giftcards_enabled'));
        $addColumn('reloadly_giftcards_client_secret', fn (Blueprint $table) => $table->string('reloadly_giftcards_client_secret', 255)->nullable()->after('reloadly_giftcards_client_id'));
        $addColumn('reloadly_giftcards_environment', fn (Blueprint $table) => $table->string('reloadly_giftcards_environment', 20)->default('sandbox')->after('reloadly_giftcards_client_secret'));
        $addColumn('reloadly_giftcards_auth_url', fn (Blueprint $table) => $table->string('reloadly_giftcards_auth_url', 255)->default('https://auth.reloadly.com/oauth/token')->after('reloadly_giftcards_environment'));
        $addColumn('reloadly_giftcards_base_url', fn (Blueprint $table) => $table->string('reloadly_giftcards_base_url', 255)->default('https://giftcards-sandbox.reloadly.com')->after('reloadly_giftcards_auth_url'));
        $addColumn('reloadly_giftcards_audience', fn (Blueprint $table) => $table->string('reloadly_giftcards_audience', 255)->default('https://giftcards-sandbox.reloadly.com')->after('reloadly_giftcards_base_url'));
        $addColumn('reloadly_giftcards_timeout_seconds', fn (Blueprint $table) => $table->unsignedSmallInteger('reloadly_giftcards_timeout_seconds')->default(20)->after('reloadly_giftcards_audience'));

        // Circle
        $addColumn('circle_enabled', fn (Blueprint $table) => $table->boolean('circle_enabled')->default(true)->after('reloadly_giftcards_timeout_seconds'));
        $addColumn('circle_api_key', fn (Blueprint $table) => $table->text('circle_api_key')->nullable()->after('circle_enabled'));
        $addColumn('circle_base_url', fn (Blueprint $table) => $table->string('circle_base_url', 255)->default('https://api.circle.com/v1/w3s')->after('circle_api_key'));
        $addColumn('circle_timeout_seconds', fn (Blueprint $table) => $table->unsignedSmallInteger('circle_timeout_seconds')->default(25)->after('circle_base_url'));
        $addColumn('circle_environment', fn (Blueprint $table) => $table->string('circle_environment', 20)->default('sandbox')->after('circle_timeout_seconds'));
        $addColumn('circle_entity_secret_hex', fn (Blueprint $table) => $table->string('circle_entity_secret_hex', 255)->nullable()->after('circle_environment'));
        $addColumn('circle_wallet_set_id', fn (Blueprint $table) => $table->string('circle_wallet_set_id', 120)->nullable()->after('circle_entity_secret_hex'));
        $addColumn('circle_account_type', fn (Blueprint $table) => $table->string('circle_account_type', 20)->default('EOA')->after('circle_wallet_set_id'));
    }

    public function down(): void
    {
        $tableName = 'provider_settings';
        if (! Schema::hasTable($tableName)) {
            return;
        }

        $dropColumns = [
            'resend_enabled',
            'resend_api_key',
            'resend_from',
            'resend_url',
            'bkash_enabled',
            'bkash_base_url',
            'bkash_username',
            'bkash_password',
            'bkash_app_key',
            'bkash_app_secret',
            'bkash_timeout_seconds',
            'dodo_enabled',
            'dodo_api_key',
            'dodo_publishable_key',
            'dodo_webhook_secret',
            'dodo_use_native_sdk',
            'dodo_environment',
            'dodo_base_url',
            'dodo_timeout_seconds',
            'dodo_add_money_product_id',
            'dodo_payment_methods',
            'reloadly_enabled',
            'reloadly_client_id',
            'reloadly_client_secret',
            'reloadly_environment',
            'reloadly_auth_url',
            'reloadly_base_url',
            'reloadly_audience',
            'reloadly_timeout_seconds',
            'reloadly_sender_country_code',
            'reloadly_sender_phone',
            'reloadly_giftcards_enabled',
            'reloadly_giftcards_client_id',
            'reloadly_giftcards_client_secret',
            'reloadly_giftcards_environment',
            'reloadly_giftcards_auth_url',
            'reloadly_giftcards_base_url',
            'reloadly_giftcards_audience',
            'reloadly_giftcards_timeout_seconds',
            'circle_enabled',
            'circle_api_key',
            'circle_base_url',
            'circle_timeout_seconds',
            'circle_environment',
            'circle_entity_secret_hex',
            'circle_wallet_set_id',
            'circle_account_type',
        ];

        foreach ($dropColumns as $column) {
            if (Schema::hasColumn($tableName, $column)) {
                Schema::table($tableName, function (Blueprint $table) use ($column): void {
                    $table->dropColumn($column);
                });
            }
        }
    }
};
