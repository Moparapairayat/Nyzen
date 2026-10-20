<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Cards and USDT now come from ZiiroPay alone, before launch, so StroWallet leaves the database:
 *  - the card KYC table loses its StroWallet name and card-holder id;
 *  - USDT addresses lose what only older addresses needed (who made them, a per-address webhook
 *    secret, retiring an old one), since ZiiroPay makes every one in a sub-account;
 *  - provider settings lose StroWallet's and TronGrid's columns, and the provider switches;
 *  - fees adjusted in the admin panel keep their values under their new names.
 */
return new class extends Migration
{
    private const PROVIDER_COLUMNS = [
        'strowallet_enabled', 'strowallet_public_key', 'strowallet_secret_key', 'strowallet_mode', 'strowallet_card_type',
        'strowallet_base_url', 'strowallet_timeout_seconds', 'strowallet_create_card_endpoint', 'strowallet_card_details_endpoint',
        'strowallet_card_transactions_endpoint', 'strowallet_fund_card_endpoint', 'strowallet_withdraw_card_endpoint',
        'strowallet_upgrade_card_limit_endpoint', 'strowallet_freeze_unfreeze_endpoint', 'strowallet_terminate_card_endpoint',
        'strowallet_terminate_action', 'virtual_card_provider', 'physical_card_provider',
        'trongrid_api_key', 'trongrid_api_url', 'tron_usdt_contract',
    ];

    private const SETTING_KEYS = [
        'services.strowallet.card_issue_fee' => 'services.cards.issue_fee',
        'services.strowallet.card_first_top_up' => 'services.cards.first_top_up',
        'services.strowallet.card_fund_fee_fixed' => 'services.cards.fund_fee_fixed',
        'services.strowallet.card_fund_fee_percent' => 'services.cards.fund_fee_percent',
        'services.strowallet.usdt.min_deposit' => 'services.usdt.min_deposit',
        'services.strowallet.usdt.review_above' => 'services.usdt.review_above',
        'services.strowallet.usdt.fee_fixed' => 'services.usdt.fee_fixed',
        'services.strowallet.usdt.fee_percent' => 'services.usdt.fee_percent',
    ];

    public function up(): void
    {
        if (Schema::hasTable('strowallet_cardholders')) {
            Schema::rename('strowallet_cardholders', 'cardholders');
        }
        if (Schema::hasColumn('cardholders', 'card_user_id')) {
            Schema::table('cardholders', fn (Blueprint $table) => $table->dropColumn('card_user_id'));
        }

        if (Schema::hasColumn('usdt_deposit_addresses', 'webhook_token_hash')) {
            Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
                $table->dropUnique('usdt_deposit_addresses_webhook_token_hash_unique');
            });
        }
        $usdtColumns = array_values(array_filter(
            ['provider', 'webhook_token_hash', 'retired_at'],
            fn (string $column) => Schema::hasColumn('usdt_deposit_addresses', $column),
        ));
        if ($usdtColumns !== []) {
            Schema::table('usdt_deposit_addresses', fn (Blueprint $table) => $table->dropColumn($usdtColumns));
        }

        $providerColumns = array_values(array_filter(self::PROVIDER_COLUMNS, fn (string $column) => Schema::hasColumn('provider_settings', $column)));
        if ($providerColumns !== []) {
            Schema::table('provider_settings', fn (Blueprint $table) => $table->dropColumn($providerColumns));
        }

        if (Schema::hasTable('admin_settings')) {
            foreach (self::SETTING_KEYS as $old => $new) {
                if (! DB::table('admin_settings')->where('key', $new)->exists()) {
                    DB::table('admin_settings')->where('key', $old)->update(['key' => $new]);
                }
                DB::table('admin_settings')->where('key', $old)->delete();
            }
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('admin_settings')) {
            foreach (self::SETTING_KEYS as $old => $new) {
                DB::table('admin_settings')->where('key', $new)->update(['key' => $old]);
            }
        }

        Schema::table('provider_settings', function (Blueprint $table): void {
            $table->boolean('strowallet_enabled')->default(true);
            $table->string('strowallet_public_key', 255)->nullable();
            $table->string('strowallet_secret_key', 255)->nullable();
            $table->string('strowallet_mode', 20)->default('live');
            $table->string('virtual_card_provider', 80)->default('ziiropay');
            $table->string('physical_card_provider', 80)->default('coming_soon');
            $table->text('trongrid_api_key')->nullable();
            $table->string('trongrid_api_url', 255)->default('https://api.trongrid.io');
            $table->string('tron_usdt_contract', 80)->default('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t');
        });

        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->string('provider', 20)->default('ziiropay')->after('network');
            $table->string('webhook_token_hash', 64)->nullable()->unique();
            $table->timestamp('retired_at')->nullable();
        });

        Schema::table('cardholders', fn (Blueprint $table) => $table->string('card_user_id', 120)->nullable());
        Schema::rename('cardholders', 'strowallet_cardholders');
    }
};
