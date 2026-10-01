<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * USDT deposits: each customer's permanent TRC20 address, and every transfer that arrived on
 * one, credited once by its on-chain hash.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('network', 20)->default('TRC20');
            $table->string('address', 120)->unique();
            $table->string('mode', 20)->default('live');
            // The webhook URL carries a secret per address; only its hash is kept.
            $table->string('webhook_token_hash', 64)->unique();
            $table->timestamp('last_checked_at')->nullable();
            $table->timestamps();
        });

        Schema::create('usdt_deposits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('usdt_deposit_address_id')->constrained()->cascadeOnDelete();
            $table->string('tx_hash', 128)->unique();
            $table->decimal('amount', 18, 6);
            $table->decimal('fee', 18, 6)->default(0);
            $table->decimal('credited_amount', 18, 2)->default(0);
            // credited | held (waiting for a person) | rejected
            $table->string('status', 20)->index();
            $table->string('hold_reason', 190)->nullable();
            $table->string('transaction_ref', 64)->nullable();
            $table->json('provider_payload')->nullable();
            $table->timestamp('credited_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('usdt_deposits');
        Schema::dropIfExists('usdt_deposit_addresses');
    }
};
