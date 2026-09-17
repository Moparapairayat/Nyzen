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
        Schema::create('user_bank_accounts', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('account_name', 140);
            $table->string('bank_name', 140);
            $table->string('account_number', 80);
            $table->string('routing_number', 80)->nullable();
            $table->string('iban', 80)->nullable();
            $table->string('swift_code', 80)->nullable();
            $table->string('currency', 3)->default('USD');
            $table->string('status', 40)->default('active');
            $table->boolean('is_default')->default(false);
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('bank_beneficiaries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('beneficiary_name', 140);
            $table->string('bank_name', 140);
            $table->string('account_number', 80);
            $table->string('bank_code', 80)->nullable();
            $table->string('swift_code', 80)->nullable();
            $table->string('country_code', 2)->nullable();
            $table->boolean('is_active')->default(true);
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'is_active']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('bank_beneficiaries');
        Schema::dropIfExists('user_bank_accounts');
    }
};
