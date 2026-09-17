<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('virtual_cards', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->string('name', 120);
            $table->string('holder_name', 140);
            $table->string('provider', 40)->default('strowallet');
            $table->string('provider_card_id', 140)->nullable();
            $table->string('provider_customer_id', 140)->nullable();
            $table->string('status', 40)->default('active');
            $table->string('currency', 3)->default('USD');
            $table->decimal('balance', 18, 2)->default(0);
            $table->string('last4', 4)->nullable();
            $table->string('valid_from', 10)->nullable();
            $table->string('valid_thru', 10)->nullable();
            $table->json('controls')->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('canceled_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
            $table->index(['provider', 'provider_card_id']);
            $table->unique(['provider', 'provider_card_id']);
        });

        Schema::create('virtual_card_transactions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('virtual_card_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('transaction_id', 140)->nullable();
            $table->string('provider_ref', 140)->nullable();
            $table->string('type', 80)->default('transaction');
            $table->string('direction', 20)->default('debit');
            $table->decimal('amount', 18, 2)->default(0);
            $table->string('currency', 3)->default('USD');
            $table->string('merchant', 190)->nullable();
            $table->text('note')->nullable();
            $table->string('status', 40)->default('completed');
            $table->json('meta')->nullable();
            $table->timestamp('posted_at')->nullable();
            $table->timestamps();

            $table->index(['virtual_card_id', 'status']);
            $table->index(['user_id', 'posted_at']);
            $table->index(['virtual_card_id', 'provider_ref']);
            $table->unique(['virtual_card_id', 'transaction_id']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('virtual_card_transactions');
        Schema::dropIfExists('virtual_cards');
    }
};
