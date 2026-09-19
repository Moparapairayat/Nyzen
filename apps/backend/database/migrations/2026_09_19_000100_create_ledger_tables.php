<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Double-entry ledger.
 *
 * Every money movement is a journal entry whose postings balance per currency.
 * Amounts are integer minor units. `ledger_accounts.balance_minor` is a cache
 * of the account's postings, maintained under a row lock in the same database
 * transaction; the postings remain the source of truth and reconciliation
 * compares the two.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ledger_accounts', function (Blueprint $table): void {
            $table->id();
            $table->string('code', 120)->unique();
            $table->string('kind', 12);
            $table->string('purpose', 40);
            $table->foreignId('user_id')->nullable()->constrained()->restrictOnDelete();
            $table->string('currency', 3);
            $table->string('normal_balance', 6);
            $table->boolean('allow_negative')->default(false);
            $table->bigInteger('balance_minor')->default(0);
            $table->timestamps();

            $table->index(['user_id', 'currency']);
        });

        Schema::create('journal_entries', function (Blueprint $table): void {
            $table->id();
            $table->string('reference', 40)->unique();
            $table->string('type', 60);
            $table->string('idempotency_key', 120)->nullable()->unique();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('description')->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('posted_at');
            $table->timestamps();

            $table->index(['user_id', 'posted_at']);
        });

        Schema::create('postings', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('journal_entry_id')->constrained()->restrictOnDelete();
            $table->foreignId('ledger_account_id')->constrained()->restrictOnDelete();
            $table->string('currency', 3);
            $table->string('direction', 6);
            $table->unsignedBigInteger('amount_minor');
            $table->timestamp('created_at')->nullable();

            $table->index('ledger_account_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('postings');
        Schema::dropIfExists('journal_entries');
        Schema::dropIfExists('ledger_accounts');
    }
};
