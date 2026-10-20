<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * ZiiroPay makes USDT addresses inside a sub-account per customer, and reports what arrived by
 * sub-account. The sub-account is kept per mode (a sandbox one means nothing live), and each
 * address remembers the sub-account it belongs to.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('ziiropay_subaccounts', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('mode', 20);
            $table->string('sub_id', 80);
            $table->timestamps();
            $table->unique(['user_id', 'mode']);
        });

        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->string('sub_id', 80)->nullable()->after('provider')->index();
        });
    }

    public function down(): void
    {
        Schema::table('usdt_deposit_addresses', function (Blueprint $table): void {
            $table->dropIndex(['sub_id']);
            $table->dropColumn('sub_id');
        });
        Schema::dropIfExists('ziiropay_subaccounts');
    }
};
