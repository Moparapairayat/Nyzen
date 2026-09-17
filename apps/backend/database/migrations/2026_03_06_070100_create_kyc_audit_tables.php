<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('kyc_webhook_events', function (Blueprint $table): void {
            $table->id();
            $table->string('provider', 40)->default('didit');
            $table->string('event_id', 180)->nullable();
            $table->string('event_hash', 64)->unique();
            $table->string('session_id', 180)->nullable();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('kyc_submission_id')->nullable()->constrained('kyc_submissions')->nullOnDelete();
            $table->string('status', 30)->default('received');
            $table->json('payload')->nullable();
            $table->timestamp('received_at')->nullable();
            $table->timestamp('processed_at')->nullable();
            $table->timestamps();

            $table->index(['provider', 'event_id'], 'kyc_webhook_events_provider_event_idx');
            $table->index(['provider', 'session_id'], 'kyc_webhook_events_provider_session_idx');
        });

        Schema::create('kyc_access_logs', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('kyc_submission_id')->nullable()->constrained('kyc_submissions')->nullOnDelete();
            $table->string('actor_type', 20)->default('user');
            $table->unsignedBigInteger('actor_id')->nullable();
            $table->string('action', 80);
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent', 500)->nullable();
            $table->json('meta')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index(['action', 'created_at'], 'kyc_access_logs_action_created_idx');
            $table->index(['kyc_submission_id', 'created_at'], 'kyc_access_logs_submission_created_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('kyc_access_logs');
        Schema::dropIfExists('kyc_webhook_events');
    }
};
