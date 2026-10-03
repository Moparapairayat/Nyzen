<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * USDT becomes a balance customers hold, in place of the euro wallet nobody could fund. Currency
 * codes were three letters everywhere; USDT has four, so every currency column grows. The euro
 * stays as a currency (bank transfers are still paid out in euros) but is no longer a wallet.
 */
return new class extends Migration
{
    /** @var list<array{0: string, 1: string, 2: bool, 3: string|null}> table, column, nullable, default */
    private const COLUMNS = [
        ['add_money_intents', 'currency', false, 'USD'],
        ['airtime_topups', 'delivered_currency', true, null],
        ['airtime_topups', 'source_currency', false, 'USD'],
        ['bill_payments', 'payout_currency', false, 'BDT'],
        ['bill_payments', 'source_currency', false, 'USD'],
        ['education_fee_payments', 'payout_currency', false, 'BDT'],
        ['education_fee_payments', 'source_currency', false, 'USD'],
        ['fx_quotes', 'from_currency', false, null],
        ['fx_quotes', 'to_currency', false, null],
        ['ledger_accounts', 'currency', false, null],
        ['mfs_transfers', 'payout_currency', false, 'BDT'],
        ['mfs_transfers', 'source_currency', false, 'USD'],
        ['payment_link_payments', 'currency', false, null],
        ['payment_links', 'currency', false, null],
        ['postings', 'currency', false, null],
        ['request_moneys', 'currency', false, 'USD'],
        ['statement_issues', 'currency', false, null],
        ['transactions', 'currency', false, 'USD'],
        ['user_bank_accounts', 'currency', false, 'USD'],
        ['virtual_card_transactions', 'currency', false, 'USD'],
        ['virtual_cards', 'currency', false, 'USD'],
        ['wallets', 'currency', false, 'USD'],
    ];

    public function up(): void
    {
        $this->dropCurrencyForeignKeys();
        $this->resize(8);

        if (Schema::hasTable('currencies')) {
            Schema::table('currencies', fn (Blueprint $table) => $table->string('code', 8)->change());
            DB::table('currencies')->updateOrInsert(
                ['code' => 'USDT'],
                ['name' => 'Tether USD', 'symbol' => 'USDT', 'exponent' => 2, 'is_active' => true, 'wallet_enabled' => true, 'sort_order' => 2, 'created_at' => now(), 'updated_at' => now()],
            );
            DB::table('currencies')->where('code', 'EUR')->update(['wallet_enabled' => false, 'sort_order' => 5, 'updated_at' => now()]);
        }

        $this->restoreCurrencyForeignKeys();
    }

    public function down(): void
    {
        $this->dropCurrencyForeignKeys();
        if (Schema::hasTable('currencies')) {
            DB::table('currencies')->where('code', 'USDT')->delete();
            DB::table('currencies')->where('code', 'EUR')->update(['wallet_enabled' => true, 'sort_order' => 2]);
            Schema::table('currencies', fn (Blueprint $table) => $table->string('code', 3)->change());
        }
        $this->resize(3);
        $this->restoreCurrencyForeignKeys();
    }

    private function dropCurrencyForeignKeys(): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            return;
        }

        if (Schema::hasTable('transactions') && Schema::hasColumn('transactions', 'currency')) {
            Schema::table('transactions', function (Blueprint $table): void {
                $table->dropForeign('transactions_currency_foreign');
            });
        }

        if (Schema::hasTable('wallets') && Schema::hasColumn('wallets', 'currency')) {
            Schema::table('wallets', function (Blueprint $table): void {
                $table->dropForeign('wallets_currency_foreign');
            });
        }
    }

    private function restoreCurrencyForeignKeys(): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            return;
        }

        if (Schema::hasTable('currencies') && Schema::hasTable('transactions') && Schema::hasColumn('transactions', 'currency')) {
            Schema::table('transactions', function (Blueprint $table): void {
                $table->foreign('currency')->references('code')->on('currencies')->restrictOnDelete();
            });
        }

        if (Schema::hasTable('currencies') && Schema::hasTable('wallets') && Schema::hasColumn('wallets', 'currency')) {
            Schema::table('wallets', function (Blueprint $table): void {
                $table->foreign('currency')->references('code')->on('currencies')->restrictOnDelete();
            });
        }
    }

    private function resize(int $length): void
    {
        foreach (self::COLUMNS as [$table, $column, $nullable, $default]) {
            if (! Schema::hasColumn($table, $column)) {
                continue;
            }
            Schema::table($table, function (Blueprint $blueprint) use ($column, $length, $nullable, $default): void {
                $definition = $blueprint->string($column, $length)->nullable($nullable);
                if ($default !== null) {
                    $definition->default($default);
                }
                $definition->change();
            });
        }
    }
};
