<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * ZiiroPay's card KYC asks a few things NyZen doesn't otherwise know (work, income, what the card
 * is for), answered once by the customer when they first order a card; and its approval comes
 * later, so where it stands is kept too.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('strowallet_cardholders', function (Blueprint $table): void {
            $table->string('occupation', 120)->nullable()->after('status');
            $table->string('employment_status', 40)->nullable()->after('occupation');
            $table->string('account_purpose', 60)->nullable()->after('employment_status');
            $table->unsignedInteger('annual_income')->nullable()->after('account_purpose');
            $table->unsignedInteger('monthly_volume')->nullable()->after('annual_income');
            $table->string('place_of_birth', 120)->nullable()->after('monthly_volume');
            $table->string('kyc_reference', 120)->nullable()->after('place_of_birth');
            $table->timestamp('kyc_checked_at')->nullable()->after('kyc_reference');
        });
    }

    public function down(): void
    {
        Schema::table('strowallet_cardholders', function (Blueprint $table): void {
            $table->dropColumn(['occupation', 'employment_status', 'account_purpose', 'annual_income', 'monthly_volume', 'place_of_birth', 'kyc_reference', 'kyc_checked_at']);
        });
    }
};
