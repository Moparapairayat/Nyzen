<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Reverses 2026_03_06_093000_enforce_single_wallet_per_user: a user holds one
 * wallet per currency again. Existing rows are untouched; their balances are
 * carried into the ledger by `php artisan ledger:open-balances` (or lazily on
 * first use).
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('wallets')) {
            return;
        }

        // Add the composite index first so the user_id foreign key always has
        // an index to rely on.
        Schema::table('wallets', function (Blueprint $table): void {
            $table->unique(['user_id', 'currency']);
        });

        Schema::table('wallets', function (Blueprint $table): void {
            $table->dropUnique('wallets_user_id_unique');
        });
    }

    public function down(): void
    {
        // Going back to one wallet per user would mean merging balances across
        // currencies, which is a money movement, not a schema change.
    }
};
