<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('investment_positions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('product_code', 80);
            $table->string('title', 160);
            $table->string('subtitle', 255)->nullable();
            $table->string('badge', 80)->nullable();
            $table->string('risk_level', 40)->nullable();
            $table->string('country_code', 6)->default('BD');
            $table->decimal('principal_bdt', 16, 2);
            $table->string('principal_currency', 8)->default('BDT');
            $table->decimal('wallet_debit_amount', 16, 2);
            $table->string('wallet_debit_currency', 8);
            $table->decimal('wallet_fee_amount', 16, 2)->default(0);
            $table->decimal('wallet_total_debit_amount', 16, 2);
            $table->decimal('fx_rate_to_bdt', 18, 8)->default(1);
            $table->decimal('expected_apy', 8, 2);
            $table->unsignedInteger('tenure_months');
            $table->string('payout_frequency', 20)->default('maturity');
            $table->string('status', 30)->default('active');
            $table->timestamp('started_at')->nullable();
            $table->timestamp('next_payout_at')->nullable();
            $table->timestamp('maturity_at')->nullable();
            $table->timestamp('last_payout_at')->nullable();
            $table->decimal('total_profit_paid_bdt', 16, 2)->default(0);
            $table->decimal('estimated_profit_bdt', 16, 2)->default(0);
            $table->decimal('estimated_total_value_bdt', 16, 2)->default(0);
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status'], 'inv_pos_user_status_idx');
            $table->index(['next_payout_at', 'status'], 'inv_pos_next_status_idx');
            $table->index(['maturity_at', 'status'], 'inv_pos_mat_status_idx');
        });

        Schema::create('investment_position_events', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('investment_position_id')->constrained('investment_positions')->cascadeOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('event_type', 40);
            $table->string('title', 160);
            $table->text('description')->nullable();
            $table->decimal('amount_bdt', 16, 2)->nullable();
            $table->decimal('wallet_amount', 16, 2)->nullable();
            $table->string('wallet_currency', 8)->nullable();
            $table->string('related_reference', 40)->nullable();
            $table->timestamp('occurred_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'event_type'], 'inv_evt_user_type_idx');
            $table->index(['investment_position_id', 'occurred_at'], 'inv_evt_pos_occ_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('investment_position_events');
        Schema::dropIfExists('investment_positions');
    }
};
