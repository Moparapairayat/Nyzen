<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('crypto_wallets', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('provider', 40)->default('internal');
            $table->string('provider_wallet_id', 120)->nullable();
            $table->string('status', 40)->default('active');
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->unique('user_id');
            $table->index(['provider', 'provider_wallet_id']);
        });

        Schema::create('crypto_balances', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('crypto_wallet_id')->constrained('crypto_wallets')->cascadeOnDelete();
            $table->string('asset_symbol', 20);
            $table->decimal('available', 24, 8)->default(0);
            $table->decimal('locked', 24, 8)->default(0);
            $table->decimal('average_buy_price_usd', 24, 8)->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->unique(['crypto_wallet_id', 'asset_symbol']);
        });

        Schema::create('crypto_addresses', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('crypto_wallet_id')->constrained('crypto_wallets')->cascadeOnDelete();
            $table->string('asset_symbol', 20);
            $table->string('network', 40);
            $table->string('address', 255);
            $table->string('memo', 120)->nullable();
            $table->string('provider_address_id', 120)->nullable();
            $table->boolean('is_primary')->default(true);
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->unique(['crypto_wallet_id', 'asset_symbol', 'network']);
            $table->index('address');
        });

        Schema::create('crypto_transactions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->foreignId('crypto_wallet_id')->constrained('crypto_wallets')->cascadeOnDelete();
            $table->string('reference', 40)->unique();
            $table->string('type', 40);
            $table->string('direction', 20);
            $table->string('asset_symbol', 20);
            $table->string('network', 40)->nullable();
            $table->decimal('crypto_amount', 24, 8)->default(0);
            $table->decimal('crypto_fee', 24, 8)->default(0);
            $table->decimal('fiat_amount', 24, 8)->default(0);
            $table->decimal('fiat_fee', 24, 8)->default(0);
            $table->string('fiat_currency', 12)->default('USD');
            $table->string('status', 40)->default('pending');
            $table->string('provider', 40)->default('internal');
            $table->string('provider_reference', 120)->nullable();
            $table->string('tx_hash', 180)->nullable();
            $table->string('source_address', 255)->nullable();
            $table->string('destination_address', 255)->nullable();
            $table->text('description')->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'type']);
            $table->index(['user_id', 'status']);
            $table->index(['asset_symbol', 'network']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('crypto_transactions');
        Schema::dropIfExists('crypto_addresses');
        Schema::dropIfExists('crypto_balances');
        Schema::dropIfExists('crypto_wallets');
    }
};
