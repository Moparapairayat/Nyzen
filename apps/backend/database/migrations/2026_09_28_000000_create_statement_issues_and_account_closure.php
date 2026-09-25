<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Every statement NyZen issues, with the figures it showed, so anyone holding a copy can
        // check it against this record on nyzen.one/verify/statement.
        Schema::create('statement_issues', function (Blueprint $table): void {
            $table->id();
            $table->string('statement_no', 32)->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('currency', 3);
            $table->date('period_start');
            $table->date('period_end');
            $table->decimal('opening_balance', 18, 2);
            $table->decimal('closing_balance', 18, 2);
            $table->decimal('money_in', 18, 2);
            $table->decimal('money_out', 18, 2);
            $table->unsignedInteger('transaction_count');
            $table->string('seal', 64);
            $table->timestamps();
        });

        Schema::table('users', function (Blueprint $table): void {
            $table->timestamp('account_closed_at')->nullable();
            $table->string('account_closure_reason', 190)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->dropColumn(['account_closed_at', 'account_closure_reason']);
        });
        Schema::dropIfExists('statement_issues');
    }
};
