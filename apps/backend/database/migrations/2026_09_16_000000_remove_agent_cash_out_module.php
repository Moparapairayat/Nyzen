<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Removes the agent cash-out module.
 *
 * The agent role existed only to back the Cash Out flow, so retiring the agent
 * product retires the table, the module toggle and the seeded provider catalog
 * rows with it. Run pre-launch: there is no cash-out history to preserve.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('cash_out_requests');

        if (Schema::hasTable('service_catalog_items')) {
            DB::table('service_catalog_items')->where('module', 'cash_out')->delete();
        }

        if (Schema::hasTable('app_module_settings') && Schema::hasColumn('app_module_settings', 'cash_out_enabled')) {
            Schema::table('app_module_settings', function (Blueprint $table): void {
                $table->dropColumn('cash_out_enabled');
            });
        }

        // Agents become ordinary customers; their wallet balances are untouched.
        if (Schema::hasTable('users')) {
            DB::table('users')->whereRaw('LOWER(role) = ?', ['agent'])->update(['role' => 'user']);
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('app_module_settings') && ! Schema::hasColumn('app_module_settings', 'cash_out_enabled')) {
            Schema::table('app_module_settings', function (Blueprint $table): void {
                $table->boolean('cash_out_enabled')->default(true);
            });
        }

        if (Schema::hasTable('cash_out_requests')) {
            return;
        }

        Schema::create('cash_out_requests', function (Blueprint $table): void {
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
    }
};
