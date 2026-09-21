<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Billers a person has paid, kept so they can pay again in one tap. The account
     * number is only stored encrypted, with a hash to find it and its last four digits.
     */
    public function up(): void
    {
        Schema::create('saved_billers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('category', 40);
            $table->string('biller_id', 80);
            $table->string('biller_name', 120);
            $table->text('account_number_encrypted');
            $table->string('account_number_hash', 128);
            $table->string('account_number_last4', 8)->nullable();
            $table->string('customer_name', 120)->nullable();
            $table->string('nickname', 60)->nullable();
            $table->decimal('last_amount', 18, 2)->nullable();
            $table->timestamp('last_paid_at')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'biller_id', 'account_number_hash'], 'saved_billers_user_biller_account_unique');
            $table->index(['user_id', 'last_paid_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('saved_billers');
    }
};
