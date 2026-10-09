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

        // Currency & FX Rates
        $addColumn('currency_provider', fn (Blueprint $table) => $table->string('currency_provider', 40)->default('currencyapi')->after('physical_card_provider'));
        $addColumn('currencyapi_api_key', fn (Blueprint $table) => $table->text('currencyapi_api_key')->nullable()->after('currency_provider'));
        $addColumn('currencyapi_base_url', fn (Blueprint $table) => $table->string('currencyapi_base_url', 255)->default('https://api.currencyapi.com/v3')->after('currencyapi_api_key'));
        $addColumn('currencylayer_api_key', fn (Blueprint $table) => $table->text('currencylayer_api_key')->nullable()->after('currencyapi_base_url'));
        $addColumn('currencylayer_base_url', fn (Blueprint $table) => $table->string('currencylayer_base_url', 255)->default('https://api.currencylayer.com')->after('currencylayer_api_key'));
        $addColumn('currency_cache_minutes', fn (Blueprint $table) => $table->unsignedSmallInteger('currency_cache_minutes')->default(30)->after('currencylayer_base_url'));
        $addColumn('fx_manual_mode', fn (Blueprint $table) => $table->boolean('fx_manual_mode')->default(false)->after('currency_cache_minutes'));
        $addColumn('fx_rate_bdt', fn (Blueprint $table) => $table->decimal('fx_rate_bdt', 10, 4)->default(120.0000)->after('fx_manual_mode'));
        $addColumn('fx_spread_percent', fn (Blueprint $table) => $table->decimal('fx_spread_percent', 6, 2)->default(0.50)->after('fx_rate_bdt'));

        // OneSignal Push Notifications
        $addColumn('onesignal_enabled', fn (Blueprint $table) => $table->boolean('onesignal_enabled')->default(true)->after('fx_spread_percent'));
        $addColumn('onesignal_app_id', fn (Blueprint $table) => $table->text('onesignal_app_id')->nullable()->after('onesignal_enabled'));
        $addColumn('onesignal_api_key', fn (Blueprint $table) => $table->text('onesignal_api_key')->nullable()->after('onesignal_app_id'));
        $addColumn('onesignal_base_url', fn (Blueprint $table) => $table->string('onesignal_base_url', 255)->default('https://api.onesignal.com')->after('onesignal_api_key'));

        // WhatsApp OTP Gateway
        $addColumn('whatsapp_enabled', fn (Blueprint $table) => $table->boolean('whatsapp_enabled')->default(true)->after('onesignal_base_url'));
        $addColumn('whatsapp_gateway_url', fn (Blueprint $table) => $table->string('whatsapp_gateway_url', 255)->default('http://127.0.0.1:3001')->after('whatsapp_enabled'));
        $addColumn('whatsapp_gateway_token', fn (Blueprint $table) => $table->text('whatsapp_gateway_token')->nullable()->after('whatsapp_gateway_url'));
        $addColumn('whatsapp_require_otp', fn (Blueprint $table) => $table->boolean('whatsapp_require_otp')->default(true)->after('whatsapp_gateway_token'));
        $addColumn('whatsapp_daily_cap', fn (Blueprint $table) => $table->unsignedSmallInteger('whatsapp_daily_cap')->default(500)->after('whatsapp_require_otp'));

        // TRON Blockchain / TronGrid
        $addColumn('trongrid_api_key', fn (Blueprint $table) => $table->text('trongrid_api_key')->nullable()->after('whatsapp_daily_cap'));
        $addColumn('trongrid_api_url', fn (Blueprint $table) => $table->string('trongrid_api_url', 255)->default('https://api.trongrid.io')->after('trongrid_api_key'));
        $addColumn('tron_usdt_contract', fn (Blueprint $table) => $table->string('tron_usdt_contract', 80)->default('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t')->after('trongrid_api_url'));

        // MaxMind GeoIP
        $addColumn('maxmind_license_key', fn (Blueprint $table) => $table->text('maxmind_license_key')->nullable()->after('tron_usdt_contract'));
    }

    public function down(): void
    {
        $columns = [
            'currency_provider', 'currencyapi_api_key', 'currencyapi_base_url',
            'currencylayer_api_key', 'currencylayer_base_url', 'currency_cache_minutes',
            'fx_manual_mode', 'fx_rate_bdt', 'fx_spread_percent',
            'onesignal_enabled', 'onesignal_app_id', 'onesignal_api_key', 'onesignal_base_url',
            'whatsapp_enabled', 'whatsapp_gateway_url', 'whatsapp_gateway_token',
            'whatsapp_require_otp', 'whatsapp_daily_cap',
            'trongrid_api_key', 'trongrid_api_url', 'tron_usdt_contract',
            'maxmind_license_key',
        ];

        Schema::table('provider_settings', function (Blueprint $table) use ($columns): void {
            foreach ($columns as $column) {
                if (Schema::hasColumn('provider_settings', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};

