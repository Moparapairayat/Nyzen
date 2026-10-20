<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * USDT moved from a customer's sub-account to NyZen's main ZiiroPay account, which pays for
 * cards. Only what is NyZen's to move goes: deposits added to USD balances and deposit fees,
 * never what customers hold as USDT.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('usdt_sweeps', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('sub_id', 64)->index();
            $table->string('network', 20);
            $table->string('to_address', 120);
            // What arrives at the main account, and what ZiiroPay took on top from the sub-account.
            $table->decimal('amount', 18, 2);
            $table->decimal('provider_fee', 18, 6)->nullable();
            // submitted | completed | failed
            $table->string('status', 20)->index();
            $table->string('provider_reference', 80)->nullable()->unique();
            $table->string('tx_hash', 128)->nullable();
            $table->string('failure_reason', 190)->nullable();
            $table->json('provider_payload')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('usdt_sweeps');
    }
};
