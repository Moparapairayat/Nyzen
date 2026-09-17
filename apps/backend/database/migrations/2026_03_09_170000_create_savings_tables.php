<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('savings_plans', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('account_number', 40)->unique();
            $table->string('partner_code', 120);
            $table->string('partner_name', 180);
            $table->string('plan_name', 180);
            $table->string('badge', 120)->nullable();
            $table->string('country_code', 10)->default('BD');
            $table->decimal('monthly_amount_bdt', 14, 2);
            $table->decimal('wallet_opening_debit_amount', 14, 2);
            $table->string('wallet_opening_debit_currency', 10);
            $table->decimal('annual_rate', 8, 2);
            $table->unsignedInteger('tenure_months');
            $table->unsignedInteger('installments_paid')->default(0);
            $table->decimal('total_contributed_bdt', 14, 2)->default(0);
            $table->decimal('expected_profit_bdt', 14, 2)->default(0);
            $table->decimal('estimated_maturity_bdt', 14, 2)->default(0);
            $table->boolean('auto_pay')->default(true);
            $table->string('status', 40)->default('active');
            $table->timestamp('started_at')->nullable();
            $table->timestamp('next_debit_at')->nullable();
            $table->timestamp('last_debit_at')->nullable();
            $table->timestamp('grace_expires_at')->nullable();
            $table->timestamp('maturity_at')->nullable();
            $table->timestamp('matured_at')->nullable();
            $table->timestamp('last_missed_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status'], 'sav_plan_user_status_idx');
            $table->index(['status', 'next_debit_at'], 'sav_plan_status_next_idx');
        });

        Schema::create('savings_plan_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('savings_plan_id')->constrained('savings_plans')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('event_type', 80);
            $table->string('title', 180);
            $table->text('description')->nullable();
            $table->decimal('amount_bdt', 14, 2)->nullable();
            $table->decimal('wallet_amount', 14, 2)->nullable();
            $table->string('wallet_currency', 10)->nullable();
            $table->string('related_reference', 40)->nullable();
            $table->timestamp('occurred_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'occurred_at'], 'sav_evt_user_occ_idx');
            $table->index(['savings_plan_id', 'occurred_at'], 'sav_evt_plan_occ_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('savings_plan_events');
        Schema::dropIfExists('savings_plans');
    }
};
