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
        Schema::create('benefit_offers', function (Blueprint $table) {
            $table->id();
            $table->string('title', 140);
            $table->string('merchant_name', 120)->nullable();
            $table->decimal('discount', 8, 2)->default(0);
            $table->string('discount_text', 60)->nullable();
            $table->text('description')->nullable();
            $table->string('color', 12)->default('#8E44FF');
            $table->string('image_url')->nullable();
            $table->dateTime('starts_at')->nullable();
            $table->dateTime('ends_at')->nullable();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();
        });

        Schema::create('benefit_coupons', function (Blueprint $table) {
            $table->id();
            $table->string('coupon_code', 80)->unique();
            $table->string('title', 140)->nullable();
            $table->text('description')->nullable();
            $table->enum('discount_type', ['fixed', 'percent'])->default('fixed');
            $table->decimal('discount_value', 12, 2)->default(0);
            $table->decimal('min_amount', 12, 2)->default(0);
            $table->decimal('max_discount', 12, 2)->nullable();
            $table->unsignedInteger('usage_limit')->nullable();
            $table->unsignedInteger('usage_count')->default(0);
            $table->dateTime('starts_at')->nullable();
            $table->dateTime('ends_at')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('benefit_coupons');
        Schema::dropIfExists('benefit_offers');
    }
};
