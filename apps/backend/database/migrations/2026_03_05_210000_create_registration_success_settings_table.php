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
        Schema::create('registration_success_settings', function (Blueprint $table) {
            $table->id();
            $table->string('title', 120)->default('Account Created');
            $table->string('subtitle', 190)->default('Your NyZen account is ready to use.');
            $table->boolean('kyc_required')->default(true);
            $table->text('next_steps')->nullable();
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('registration_success_settings');
    }
};
