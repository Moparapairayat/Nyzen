<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('remittance_beneficiaries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('nickname', 140)->nullable();
            $table->string('recipient_name', 140);
            $table->string('recipient_phone', 40)->nullable();
            $table->string('recipient_address', 255)->nullable();
            $table->string('corridor_id', 120);
            $table->string('corridor_name', 140)->nullable();
            $table->string('corridor_country', 140)->nullable();
            $table->string('corridor_country_code', 6)->nullable();
            $table->string('delivery_method', 80);
            $table->string('payout_currency', 3);
            $table->string('payout_account', 120);
            $table->string('payout_provider', 120)->nullable();
            $table->string('purpose', 120)->nullable();
            $table->boolean('is_active')->default(true);
            $table->boolean('is_favorite')->default(false);
            $table->timestamp('last_used_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'is_active']);
            $table->index(['user_id', 'last_used_at']);
        });

        Schema::create('remittance_quotes', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('quote_id', 80)->unique();
            $table->string('status', 40)->default('active');
            $table->string('corridor_id', 120);
            $table->string('delivery_method', 80);
            $table->string('source_currency', 3);
            $table->string('payout_currency', 3);
            $table->decimal('source_amount', 18, 2);
            $table->decimal('source_fee', 18, 2);
            $table->decimal('total_debit', 18, 2);
            $table->decimal('payout_amount', 18, 2);
            $table->decimal('payout_fee', 18, 2)->default(0);
            $table->decimal('recipient_gets', 18, 2);
            $table->decimal('fx_rate', 18, 8)->default(1);
            $table->timestamp('expires_at');
            $table->timestamp('used_at')->nullable();
            $table->json('payload');
            $table->timestamps();

            $table->index(['user_id', 'status']);
            $table->index(['user_id', 'expires_at']);
        });

        Schema::create('remittance_status_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('transaction_id')->constrained('transactions')->cascadeOnDelete();
            $table->string('code', 80);
            $table->string('label', 140);
            $table->text('description')->nullable();
            $table->string('state', 40)->default('todo');
            $table->unsignedSmallInteger('sort_order')->default(0);
            $table->string('actor', 60)->nullable();
            $table->timestamp('happened_at')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['transaction_id', 'sort_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('remittance_status_logs');
        Schema::dropIfExists('remittance_quotes');
        Schema::dropIfExists('remittance_beneficiaries');
    }
};
