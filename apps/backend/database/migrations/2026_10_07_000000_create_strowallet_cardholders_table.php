<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * A customer registered at Strowallet as a card holder, which every card needs first. Only the
 * provider's ids and the outcome are kept; the identity details stay with the KYC record.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('strowallet_cardholders', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('customer_email', 190);
            $table->string('card_user_id', 120)->nullable();
            $table->string('customer_id', 120)->nullable();
            $table->string('mode', 20)->default('live');
            // registered | failed
            $table->string('status', 20);
            $table->string('last_error', 255)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('strowallet_cardholders');
    }
};
