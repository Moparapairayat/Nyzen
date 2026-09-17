<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('loans', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('offer_id')->nullable();
            $table->string('offer_label')->nullable();
            $table->unsignedInteger('score')->default(0);
            $table->decimal('principal_bdt', 18, 2)->default(0);
            $table->decimal('service_fee_bdt', 18, 2)->default(0);
            $table->decimal('total_repayable_bdt', 18, 2)->default(0);
            $table->decimal('wallet_credit_amount', 18, 2)->default(0);
            $table->string('wallet_credit_currency', 3)->default('USD');
            $table->decimal('fx_rate_to_bdt', 18, 8)->default(1);
            $table->decimal('monthly_installment_bdt', 18, 2)->default(0);
            $table->unsignedInteger('tenure_months')->default(0);
            $table->decimal('annual_rate', 8, 2)->default(0);
            $table->timestamp('disbursed_at')->nullable();
            $table->timestamp('next_due_at')->nullable();
            $table->timestamp('maturity_at')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamp('closed_at')->nullable();
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
            $table->index(['status', 'next_due_at']);
        });

        Schema::create('loan_installments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('loan_id')->constrained('loans')->cascadeOnDelete();
            $table->unsignedInteger('installment_no');
            $table->timestamp('due_at')->nullable();
            $table->decimal('principal_bdt', 18, 2)->default(0);
            $table->decimal('fee_bdt', 18, 2)->default(0);
            $table->decimal('total_due_bdt', 18, 2)->default(0);
            $table->decimal('paid_bdt', 18, 2)->default(0);
            $table->decimal('remaining_due_bdt', 18, 2)->default(0);
            $table->string('status')->default('pending');
            $table->timestamp('paid_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->unique(['loan_id', 'installment_no']);
            $table->index(['loan_id', 'status']);
        });

        Schema::create('loan_repayments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('loan_id')->nullable()->constrained('loans')->nullOnDelete();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('success');
            $table->string('mode')->default('due');
            $table->decimal('repayment_bdt', 18, 2)->default(0);
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('fx_rate_to_bdt', 18, 8)->default(1);
            $table->json('paid_installments')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['loan_id', 'created_at']);
            $table->index(['user_id', 'status']);
        });

        Schema::create('cash_out_requests', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->foreignId('agent_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('provider')->nullable();
            $table->string('provider_reference')->nullable();
            $table->string('agent_name')->nullable();
            $table->string('agent_identifier')->nullable();
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('source_fee', 18, 2)->default(0);
            $table->decimal('source_total_debit', 18, 2)->default(0);
            $table->string('payout_currency', 3)->default('BDT');
            $table->decimal('payout_amount', 18, 2)->default(0);
            $table->decimal('fx_rate_to_payout', 18, 8)->default(1);
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('mfs_transfers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('provider')->nullable();
            $table->string('provider_reference')->nullable();
            $table->string('recipient_name')->nullable();
            $table->string('recipient_mobile')->nullable();
            $table->string('purpose')->nullable();
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('source_fee', 18, 2)->default(0);
            $table->decimal('source_total_debit', 18, 2)->default(0);
            $table->string('payout_currency', 3)->default('BDT');
            $table->decimal('payout_amount', 18, 2)->default(0);
            $table->decimal('fx_rate_to_payout', 18, 8)->default(1);
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('bill_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('category')->nullable();
            $table->string('biller_id')->nullable();
            $table->string('biller_name')->nullable();
            $table->string('account_number')->nullable();
            $table->string('customer_name')->nullable();
            $table->string('billing_month')->nullable();
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('source_fee', 18, 2)->default(0);
            $table->decimal('source_total_debit', 18, 2)->default(0);
            $table->string('payout_currency', 3)->default('BDT');
            $table->decimal('payout_amount', 18, 2)->default(0);
            $table->decimal('fx_rate_to_payout', 18, 8)->default(1);
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('gift_card_orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('provider')->nullable();
            $table->string('provider_reference')->nullable();
            $table->string('product_id')->nullable();
            $table->string('product_name')->nullable();
            $table->string('brand_name')->nullable();
            $table->string('category_name')->nullable();
            $table->string('recipient_name')->nullable();
            $table->string('recipient_email')->nullable();
            $table->unsignedInteger('quantity')->default(1);
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('source_fee', 18, 2)->default(0);
            $table->decimal('source_total_debit', 18, 2)->default(0);
            $table->string('recipient_currency', 3)->nullable();
            $table->decimal('recipient_total', 18, 2)->default(0);
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('airtime_topups', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('provider')->nullable();
            $table->string('provider_reference')->nullable();
            $table->string('country_code', 2)->nullable();
            $table->string('operator_id')->nullable();
            $table->string('operator_name')->nullable();
            $table->string('recipient_mobile')->nullable();
            $table->string('recipient_name')->nullable();
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('source_fee', 18, 2)->default(0);
            $table->decimal('source_total_debit', 18, 2)->default(0);
            $table->string('delivered_currency', 3)->nullable();
            $table->decimal('delivered_amount', 18, 2)->default(0);
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('education_fee_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('institution_id')->nullable();
            $table->string('institution_name')->nullable();
            $table->string('student_name')->nullable();
            $table->string('student_identifier')->nullable();
            $table->string('fee_type')->nullable();
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('source_fee', 18, 2)->default(0);
            $table->decimal('source_total_debit', 18, 2)->default(0);
            $table->string('payout_currency', 3)->default('BDT');
            $table->decimal('payout_amount', 18, 2)->default(0);
            $table->decimal('fx_rate_to_payout', 18, 8)->default(1);
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('microfinance_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('institution_id')->nullable();
            $table->string('institution_name')->nullable();
            $table->string('member_name')->nullable();
            $table->string('member_identifier')->nullable();
            $table->string('registered_mobile')->nullable();
            $table->string('branch_name')->nullable();
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('source_fee', 18, 2)->default(0);
            $table->decimal('source_total_debit', 18, 2)->default(0);
            $table->string('payout_currency', 3)->default('BDT');
            $table->decimal('payout_amount', 18, 2)->default(0);
            $table->decimal('fx_rate_to_payout', 18, 8)->default(1);
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('donation_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('wallet_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->unique()->constrained('transactions')->nullOnDelete();
            $table->string('reference')->unique();
            $table->string('status')->default('pending');
            $table->string('campaign_id')->nullable();
            $table->string('campaign_name')->nullable();
            $table->string('cause')->nullable();
            $table->string('donor_name')->nullable();
            $table->string('donor_email')->nullable();
            $table->string('source_currency', 3)->default('USD');
            $table->decimal('source_amount', 18, 2)->default(0);
            $table->decimal('source_fee', 18, 2)->default(0);
            $table->decimal('source_total_debit', 18, 2)->default(0);
            $table->string('campaign_currency', 3)->default('BDT');
            $table->decimal('campaign_amount', 18, 2)->default(0);
            $table->decimal('fx_rate_to_campaign', 18, 8)->default(1);
            $table->json('timeline')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('donation_payments');
        Schema::dropIfExists('microfinance_payments');
        Schema::dropIfExists('education_fee_payments');
        Schema::dropIfExists('airtime_topups');
        Schema::dropIfExists('gift_card_orders');
        Schema::dropIfExists('bill_payments');
        Schema::dropIfExists('mfs_transfers');
        Schema::dropIfExists('cash_out_requests');
        Schema::dropIfExists('loan_repayments');
        Schema::dropIfExists('loan_installments');
        Schema::dropIfExists('loans');
    }
};
