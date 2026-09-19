<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * A conversion quote: the exact amounts and rates the customer was shown,
 * held for a short window and usable once. Rates are stored as decimal
 * strings so a conversion can always be explained after the fact.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fx_quotes', function (Blueprint $table): void {
            $table->id();
            $table->uuid('uuid')->unique();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('from_currency', 3);
            $table->string('to_currency', 3);
            $table->bigInteger('sell_minor');
            $table->bigInteger('buy_minor');
            $table->bigInteger('spread_minor');
            $table->string('mid_rate', 32);
            $table->string('customer_rate', 32);
            $table->string('spread_percent', 16);
            $table->string('status', 12)->default('open');
            $table->timestamp('expires_at');
            $table->foreignId('journal_entry_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('converted_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fx_quotes');
    }
};
