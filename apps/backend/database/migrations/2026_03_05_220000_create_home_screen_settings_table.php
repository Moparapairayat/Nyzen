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
        Schema::create('home_screen_settings', function (Blueprint $table) {
            $table->id();
            $table->string('wallet_card_title', 120)->default('Your wallet balance');
            $table->string('wallet_light_start', 12)->default('#4B2FA3');
            $table->string('wallet_light_mid', 12)->default('#6A38C2');
            $table->string('wallet_light_end', 12)->default('#A66BFF');
            $table->string('wallet_dark_start', 12)->default('#17123A');
            $table->string('wallet_dark_mid', 12)->default('#3F2B96');
            $table->string('wallet_dark_end', 12)->default('#8E44FF');
            $table->json('quick_actions')->nullable();
            $table->json('services')->nullable();
            $table->json('banners')->nullable();
            $table->json('offers')->nullable();
            $table->json('feature_tiles')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->index(['is_active', 'updated_at']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('home_screen_settings');
    }
};
