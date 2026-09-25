<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Makes the database itself refuse what the application must never write:
 * - every wallet transaction points at the journal entry that moved the money, as a real
 *   foreign key rather than a reference tucked inside `meta`;
 * - wallets and transactions only use currencies NyZen supports;
 * - directions are debit or credit, postings move a positive amount, and no amount or
 *   wallet balance is negative.
 */
return new class extends Migration
{
    /** @var array<string, array<string, string>> table => [constraint => condition] */
    private const CHECKS = [
        'transactions' => [
            'transactions_direction_check' => "direction IN ('debit', 'credit')",
            'transactions_amounts_check' => 'amount >= 0 AND fee >= 0 AND net_amount >= 0',
        ],
        'postings' => [
            'postings_direction_check' => "direction IN ('debit', 'credit')",
            'postings_amount_check' => 'amount_minor > 0',
        ],
        'wallets' => [
            'wallets_balance_check' => 'balance >= 0',
        ],
    ];

    public function up(): void
    {
        Schema::table('transactions', function (Blueprint $table) {
            $table->foreignId('journal_entry_id')->nullable()->after('wallet_id')
                ->constrained('journal_entries')->restrictOnDelete();
        });

        $mysql = DB::connection()->getDriverName() === 'mysql';

        // Earlier rows kept the entry's reference in meta; link them too.
        if ($mysql) {
            DB::statement(<<<'SQL'
                UPDATE transactions t
                JOIN journal_entries je ON je.reference = JSON_UNQUOTE(JSON_EXTRACT(t.meta, '$.journal_entry'))
                SET t.journal_entry_id = je.id
                WHERE t.journal_entry_id IS NULL
                SQL);
        }

        Schema::table('wallets', function (Blueprint $table) {
            $table->foreign('currency')->references('code')->on('currencies')->restrictOnDelete();
        });
        Schema::table('transactions', function (Blueprint $table) {
            $table->foreign('currency')->references('code')->on('currencies')->restrictOnDelete();
        });

        // SQLite (the test database) cannot add a CHECK to an existing table.
        if ($mysql) {
            foreach (self::CHECKS as $table => $checks) {
                foreach ($checks as $name => $condition) {
                    DB::statement("ALTER TABLE {$table} ADD CONSTRAINT {$name} CHECK ({$condition})");
                }
            }
        }
    }

    public function down(): void
    {
        if (DB::connection()->getDriverName() === 'mysql') {
            foreach (self::CHECKS as $table => $checks) {
                foreach (array_keys($checks) as $name) {
                    DB::statement("ALTER TABLE {$table} DROP CHECK {$name}");
                }
            }
        }

        Schema::table('transactions', function (Blueprint $table) {
            $table->dropForeign(['currency']);
            $table->dropConstrainedForeignId('journal_entry_id');
        });
        Schema::table('wallets', function (Blueprint $table) {
            $table->dropForeign(['currency']);
        });
    }
};
