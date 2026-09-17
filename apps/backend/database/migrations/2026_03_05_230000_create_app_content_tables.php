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
        Schema::create('app_policies', function (Blueprint $table) {
            $table->id();
            $table->string('key', 100)->unique();
            $table->string('title', 160);
            $table->longText('content')->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('app_faqs', function (Blueprint $table) {
            $table->id();
            $table->string('question', 220);
            $table->longText('answer')->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('app_module_settings', function (Blueprint $table) {
            $table->id();
            $table->boolean('maintenance_mode')->default(false);
            $table->boolean('wallet_enabled')->default(true);
            $table->boolean('transfer_enabled')->default(true);
            $table->boolean('cash_out_enabled')->default(true);
            $table->boolean('payment_enabled')->default(true);
            $table->boolean('bill_pay_enabled')->default(true);
            $table->boolean('request_money_enabled')->default(true);
            $table->boolean('bank_transfer_enabled')->default(true);
            $table->boolean('benefits_enabled')->default(true);
            $table->boolean('airtime_enabled')->default(true);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('app_module_settings');
        Schema::dropIfExists('app_faqs');
        Schema::dropIfExists('app_policies');
    }
};
