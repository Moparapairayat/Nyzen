<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // A link someone shares to be paid through: a fixed amount or whatever the payer chooses,
        // once or many times, until it expires or its owner turns it off.
        Schema::create('payment_links', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('slug', 24)->unique();
            $table->decimal('amount', 18, 2)->nullable();
            $table->string('currency', 3);
            $table->string('note', 140);
            $table->boolean('reusable')->default(false);
            $table->string('status', 16)->default('active');
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('deactivated_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
        });

        Schema::create('payment_link_payments', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('payment_link_id')->constrained()->cascadeOnDelete();
            $table->foreignId('payer_user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('payer_name', 140);
            $table->decimal('amount', 18, 2);
            $table->string('currency', 3);
            // The payer's and the owner's side of the wallet movement.
            $table->foreignId('payer_transaction_id')->nullable()->constrained('transactions')->nullOnDelete();
            $table->foreignId('receiver_transaction_id')->nullable()->constrained('transactions')->nullOnDelete();
            $table->string('channel', 12)->default('app');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payment_link_payments');
        Schema::dropIfExists('payment_links');
    }
};
