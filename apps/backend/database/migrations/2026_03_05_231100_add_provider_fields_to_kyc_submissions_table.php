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
        Schema::table('kyc_submissions', function (Blueprint $table) {
            if (! Schema::hasColumn('kyc_submissions', 'provider')) {
                $table->string('provider', 40)->nullable()->after('status');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_session_id')) {
                $table->string('provider_session_id', 140)->nullable()->after('provider');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_session_token')) {
                $table->string('provider_session_token', 255)->nullable()->after('provider_session_id');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_verification_url')) {
                $table->string('provider_verification_url', 500)->nullable()->after('provider_session_token');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_reference_id')) {
                $table->string('provider_reference_id', 140)->nullable()->after('provider_verification_url');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_status')) {
                $table->string('provider_status', 80)->nullable()->after('provider_reference_id');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_decision')) {
                $table->string('provider_decision', 80)->nullable()->after('provider_status');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_payload')) {
                $table->json('provider_payload')->nullable()->after('provider_decision');
            }
            if (! Schema::hasColumn('kyc_submissions', 'provider_last_webhook_at')) {
                $table->timestamp('provider_last_webhook_at')->nullable()->after('provider_payload');
            }
        });

        Schema::table('kyc_submissions', function (Blueprint $table) {
            $table->index(['provider', 'provider_session_id'], 'kyc_submissions_provider_session_idx');
            $table->index(['provider', 'provider_reference_id'], 'kyc_submissions_provider_reference_idx');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('kyc_submissions', function (Blueprint $table) {
            $table->dropIndex('kyc_submissions_provider_session_idx');
            $table->dropIndex('kyc_submissions_provider_reference_idx');
        });

        Schema::table('kyc_submissions', function (Blueprint $table) {
            $table->dropColumn([
                'provider',
                'provider_session_id',
                'provider_session_token',
                'provider_verification_url',
                'provider_reference_id',
                'provider_status',
                'provider_decision',
                'provider_payload',
                'provider_last_webhook_at',
            ]);
        });
    }
};
