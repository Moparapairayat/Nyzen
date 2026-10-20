<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * USDC can now be received too, each coin with its own address per network (ZiiroPay may give
 * USDT and USDC one shared 0x address on a chain, so an address is unique per network and coin).
 * And customers can send USDT out: each send, from the moment it leaves their balance until
 * ZiiroPay says it went, or it is paid back.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->string('coin', 8)->default('USDT')->after('network');
        });
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropUnique('usdt_deposit_addresses_address_network_unique');
            $table->unique(['address', 'network', 'coin'], 'usdt_deposit_addresses_address_network_coin_unique');
        });
        Schema::table('usdt_deposits', function (Blueprint $table): void {
            $table->string('coin', 8)->default('USDT')->after('usdt_deposit_address_id');
        });

        Schema::create('usdt_withdrawals', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('coin', 8)->default('USDT');
            $table->string('network', 20);
            $table->string('to_address', 120);
            // What the recipient gets, and what we charged on top.
            $table->decimal('amount', 18, 2);
            $table->decimal('fee', 18, 2)->default(0);
            // What ZiiroPay itself took from the sub-account for the send.
            $table->decimal('provider_fee', 18, 6)->nullable();
            // sending | review (waits for a person) | submitted | completed | failed (paid back)
            $table->string('status', 20)->index();
            $table->string('hold_reason', 190)->nullable();
            $table->string('sub_id', 64)->nullable();
            $table->string('mode', 20)->default('live');
            $table->string('provider_reference', 80)->nullable()->unique();
            $table->string('tx_hash', 128)->nullable();
            $table->string('transaction_ref', 64)->nullable();
            $table->string('refund_ref', 64)->nullable();
            $table->json('provider_payload')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('usdt_withdrawals');
        Schema::table('usdt_deposits', fn (Blueprint $table) => $table->dropColumn('coin'));
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropUnique('usdt_deposit_addresses_address_network_coin_unique');
            $table->unique(['address', 'network'], 'usdt_deposit_addresses_address_network_unique');
        });
        Schema::table('usdt_deposit_addresses', fn (Blueprint $table) => $table->dropColumn('coin'));
    }
};
