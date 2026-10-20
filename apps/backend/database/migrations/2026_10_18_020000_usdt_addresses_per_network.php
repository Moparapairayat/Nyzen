<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * USDT can now arrive on more than one network, each with its own address in the customer's
 * sub-account. ZiiroPay may hand out one 0x address for several EVM networks, so an address is
 * unique per network rather than on its own.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropUnique('usdt_deposit_addresses_address_unique');
            $table->unique(['address', 'network'], 'usdt_deposit_addresses_address_network_unique');
            $table->index(['user_id', 'network'], 'usdt_deposit_addresses_user_network_index');
        });
    }

    public function down(): void
    {
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropIndex('usdt_deposit_addresses_user_network_index');
            $table->dropUnique('usdt_deposit_addresses_address_network_unique');
            $table->unique('address', 'usdt_deposit_addresses_address_unique');
        });
    }
};
