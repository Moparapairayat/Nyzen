<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * USDT that arrives can be added to the customer's USDT balance, or to their USD balance one to
 * one (less the deposit fee). The choice is the customer's, kept with their ZiiroPay sub-account,
 * and applies to whatever arrives on any of their addresses from then on.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ziiropay_subaccounts', function (Blueprint $table): void {
            $table->string('credit_currency', 4)->default('USDT')->after('sub_id');
        });
        // The balance each deposit went to, as it was when the deposit was credited.
        Schema::table('usdt_deposits', function (Blueprint $table): void {
            $table->string('credited_currency', 4)->default('USDT')->after('credited_amount');
        });
    }

    public function down(): void
    {
        Schema::table('usdt_deposits', function (Blueprint $table): void {
            $table->dropColumn('credited_currency');
        });
        Schema::table('ziiropay_subaccounts', function (Blueprint $table): void {
            $table->dropColumn('credit_currency');
        });
    }
};
