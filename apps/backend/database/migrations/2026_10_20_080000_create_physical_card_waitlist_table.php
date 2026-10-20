<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Customers who want the physical card when it comes: one place in line each, and where it
 * should be delivered, so we know how many cards to order and for which cities.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('physical_card_waitlist', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('city', 80)->nullable();
            $table->string('country_code', 2)->nullable()->index();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('physical_card_waitlist');
    }
};
