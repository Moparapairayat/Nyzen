<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('kyc_submissions', function (Blueprint $table): void {
            if (! Schema::hasColumn('kyc_submissions', 'tier')) {
                $table->string('tier', 20)->default('basic')->after('level');
            }
            if (! Schema::hasColumn('kyc_submissions', 'risk_score')) {
                $table->unsignedSmallInteger('risk_score')->default(0)->after('status');
            }
            if (! Schema::hasColumn('kyc_submissions', 'risk_level')) {
                $table->string('risk_level', 20)->default('low')->after('risk_score');
            }
            if (! Schema::hasColumn('kyc_submissions', 'risk_flags')) {
                $table->json('risk_flags')->nullable()->after('risk_level');
            }
            if (! Schema::hasColumn('kyc_submissions', 'escalation_required')) {
                $table->boolean('escalation_required')->default(false)->after('risk_flags');
            }
            if (! Schema::hasColumn('kyc_submissions', 'escalation_reason')) {
                $table->text('escalation_reason')->nullable()->after('escalation_required');
            }
            if (! Schema::hasColumn('kyc_submissions', 'status_history')) {
                $table->json('status_history')->nullable()->after('provider_payload');
            }
            if (! Schema::hasColumn('kyc_submissions', 'status_changed_at')) {
                $table->timestamp('status_changed_at')->nullable()->after('status_history');
            }
            if (! Schema::hasColumn('kyc_submissions', 'last_provider_sync_at')) {
                $table->timestamp('last_provider_sync_at')->nullable()->after('provider_last_webhook_at');
            }
            if (! Schema::hasColumn('kyc_submissions', 'retention_expires_at')) {
                $table->timestamp('retention_expires_at')->nullable()->after('last_provider_sync_at');
            }
            if (! Schema::hasColumn('kyc_submissions', 'pii_redacted_at')) {
                $table->timestamp('pii_redacted_at')->nullable()->after('retention_expires_at');
            }
            if (! Schema::hasColumn('kyc_submissions', 'webhook_last_event_id')) {
                $table->string('webhook_last_event_id', 180)->nullable()->after('provider_last_webhook_at');
            }
            if (! Schema::hasColumn('kyc_submissions', 'webhook_last_event_hash')) {
                $table->string('webhook_last_event_hash', 64)->nullable()->after('webhook_last_event_id');
            }
            if (! Schema::hasColumn('kyc_submissions', 'rejection_reason_code')) {
                $table->string('rejection_reason_code', 80)->nullable()->after('rejection_reason');
            }
            if (! Schema::hasColumn('kyc_submissions', 'rejection_reason_i18n')) {
                $table->json('rejection_reason_i18n')->nullable()->after('rejection_reason_code');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_payload_encrypted')) {
                $table->longText('provider_payload_encrypted')->nullable()->after('provider_payload');
            }
        });

        Schema::table('kyc_submissions', function (Blueprint $table): void {
            $table->index(['status', 'escalation_required'], 'kyc_submissions_status_escalation_idx');
            $table->index(['tier', 'status'], 'kyc_submissions_tier_status_idx');
        });
    }

    public function down(): void
    {
        Schema::table('kyc_submissions', function (Blueprint $table): void {
            $table->dropIndex('kyc_submissions_status_escalation_idx');
            $table->dropIndex('kyc_submissions_tier_status_idx');
        });

        Schema::table('kyc_submissions', function (Blueprint $table): void {
            $table->dropColumn([
                'tier',
                'risk_score',
                'risk_level',
                'risk_flags',
                'escalation_required',
                'escalation_reason',
                'status_history',
                'status_changed_at',
                'last_provider_sync_at',
                'retention_expires_at',
                'pii_redacted_at',
                'webhook_last_event_id',
                'webhook_last_event_hash',
                'rejection_reason_code',
                'rejection_reason_i18n',
                'provider_payload_encrypted',
            ]);
        });
    }
};
