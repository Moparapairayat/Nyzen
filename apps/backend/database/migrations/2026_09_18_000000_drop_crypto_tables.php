<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Crypto (Circle wallets and provider settings, Binance USDT deposits) was
 * removed from the product and will be rebuilt later behind a provider
 * interface. Existing Home service tiles pointing at the removed screen are
 * dropped so the app never navigates to it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('crypto_transactions');
        Schema::dropIfExists('crypto_addresses');
        Schema::dropIfExists('crypto_balances');
        Schema::dropIfExists('crypto_wallets');

        if (Schema::hasTable('provider_settings')) {
            $circleColumns = array_values(array_filter(
                [
                    'circle_enabled',
                    'circle_api_key',
                    'circle_base_url',
                    'circle_timeout_seconds',
                    'circle_environment',
                    'circle_entity_secret_hex',
                    'circle_wallet_set_id',
                    'circle_account_type',
                ],
                fn (string $column) => Schema::hasColumn('provider_settings', $column),
            ));
            if ($circleColumns !== []) {
                Schema::table('provider_settings', fn (Blueprint $table) => $table->dropColumn($circleColumns));
            }
        }

        if (! Schema::hasTable('home_screen_settings')) {
            return;
        }

        foreach (['services', 'feature_tiles'] as $column) {
            if (! Schema::hasColumn('home_screen_settings', $column)) {
                continue;
            }

            foreach (DB::table('home_screen_settings')->get(['id', $column]) as $row) {
                $items = json_decode((string) $row->{$column}, true);
                if (! is_array($items)) {
                    continue;
                }
                $kept = array_values(array_filter(
                    $items,
                    fn ($item) => ! is_array($item) || ($item['screen'] ?? null) !== 'CryptoScreen',
                ));
                if (count($kept) !== count($items)) {
                    DB::table('home_screen_settings')->where('id', $row->id)->update([
                        $column => json_encode($kept),
                    ]);
                }
            }
        }
    }

    public function down(): void
    {
        // Crypto data cannot be restored; the module will be rebuilt from scratch.
    }
};
