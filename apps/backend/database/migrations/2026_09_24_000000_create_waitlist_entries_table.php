<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('waitlist_entries', function (Blueprint $table): void {
            $table->id();
            $table->string('email')->unique();
            $table->string('name')->nullable();
            // Shared as nyzen.app/?ref=CODE; each friend who joins with it moves the owner up.
            $table->string('referral_code', 16)->unique();
            $table->string('referred_by', 16)->nullable()->index();
            $table->unsignedInteger('referrals_count')->default(0);
            $table->string('source', 40)->nullable();
            $table->string('ip', 45)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('waitlist_entries');
    }
};
