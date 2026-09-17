<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('financial_operation_audits', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->constrained('transactions')->nullOnDelete();
            $table->string('entity_type');
            $table->string('entity_id');
            $table->string('reference')->nullable();
            $table->string('action');
            $table->string('status_before')->nullable();
            $table->string('status_after')->nullable();
            $table->string('actor_type')->nullable();
            $table->string('actor_id')->nullable();
            $table->json('payload')->nullable();
            $table->timestamp('occurred_at');

            $table->index(['entity_type', 'entity_id'], 'financial_operation_audits_entity_idx');
            $table->index(['transaction_id', 'occurred_at'], 'financial_operation_audits_tx_occurred_idx');
            $table->index(['user_id', 'occurred_at'], 'financial_operation_audits_user_occurred_idx');
            $table->index(['reference'], 'financial_operation_audits_reference_idx');
        });

        Schema::create('reconciliation_issues', function (Blueprint $table) {
            $table->id();
            $table->string('issue_key')->unique();
            $table->string('domain_type');
            $table->string('issue_code');
            $table->string('severity')->default('medium');
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('transaction_id')->nullable()->constrained('transactions')->nullOnDelete();
            $table->string('operational_id')->nullable();
            $table->string('reference')->nullable();
            $table->text('message');
            $table->json('payload')->nullable();
            $table->timestamp('first_seen_at')->nullable();
            $table->timestamp('last_seen_at')->nullable();
            $table->timestamp('resolved_at')->nullable();
            $table->text('resolution_note')->nullable();
            $table->timestamps();

            $table->index(['domain_type', 'resolved_at'], 'reconciliation_issues_domain_resolved_idx');
            $table->index(['transaction_id', 'resolved_at'], 'reconciliation_issues_tx_resolved_idx');
            $table->index(['reference'], 'reconciliation_issues_reference_idx');
        });

        if (Schema::hasTable('api_idempotency_keys')) {
            Schema::table('api_idempotency_keys', function (Blueprint $table) {
                $table->index(['is_completed', 'expires_at'], 'api_idempotency_keys_completed_expires_idx');
                $table->index(['expires_at'], 'api_idempotency_keys_expires_idx');
            });
        }

        $this->addOperationalIndexes('loans', [
            ['user_id', 'created_at', 'loans_user_created_idx'],
            ['status', 'created_at', 'loans_status_created_idx'],
        ]);
        $this->addOperationalIndexes('loan_repayments', [
            ['user_id', 'created_at', 'loan_repayments_user_created_idx'],
            ['status', 'created_at', 'loan_repayments_status_created_idx'],
        ]);
        $this->addOperationalIndexes('cash_out_requests', [
            ['user_id', 'created_at', 'cash_out_requests_user_created_idx'],
            ['status', 'created_at', 'cash_out_requests_status_created_idx'],
            ['provider_reference', 'cash_out_requests_provider_reference_idx'],
        ]);
        $this->addOperationalIndexes('mfs_transfers', [
            ['user_id', 'created_at', 'mfs_transfers_user_created_idx'],
            ['status', 'created_at', 'mfs_transfers_status_created_idx'],
            ['provider_reference', 'mfs_transfers_provider_reference_idx'],
        ]);
        $this->addOperationalIndexes('bill_payments', [
            ['user_id', 'created_at', 'bill_payments_user_created_idx'],
            ['status', 'created_at', 'bill_payments_status_created_idx'],
        ]);
        $this->addOperationalIndexes('gift_card_orders', [
            ['user_id', 'created_at', 'gift_card_orders_user_created_idx'],
            ['status', 'created_at', 'gift_card_orders_status_created_idx'],
            ['provider_reference', 'gift_card_orders_provider_reference_idx'],
        ]);
        $this->addOperationalIndexes('airtime_topups', [
            ['user_id', 'created_at', 'airtime_topups_user_created_idx'],
            ['status', 'created_at', 'airtime_topups_status_created_idx'],
            ['provider_reference', 'airtime_topups_provider_reference_idx'],
        ]);
        $this->addOperationalIndexes('education_fee_payments', [
            ['user_id', 'created_at', 'education_fee_payments_user_created_idx'],
            ['status', 'created_at', 'education_fee_payments_status_created_idx'],
        ]);
        $this->addOperationalIndexes('microfinance_payments', [
            ['user_id', 'created_at', 'microfinance_payments_user_created_idx'],
            ['status', 'created_at', 'microfinance_payments_status_created_idx'],
        ]);
        $this->addOperationalIndexes('donation_payments', [
            ['user_id', 'created_at', 'donation_payments_user_created_idx'],
            ['status', 'created_at', 'donation_payments_status_created_idx'],
        ]);
    }

    public function down(): void
    {
        $this->dropOperationalIndexes('donation_payments', [
            'donation_payments_user_created_idx',
            'donation_payments_status_created_idx',
        ]);
        $this->dropOperationalIndexes('microfinance_payments', [
            'microfinance_payments_user_created_idx',
            'microfinance_payments_status_created_idx',
        ]);
        $this->dropOperationalIndexes('education_fee_payments', [
            'education_fee_payments_user_created_idx',
            'education_fee_payments_status_created_idx',
        ]);
        $this->dropOperationalIndexes('airtime_topups', [
            'airtime_topups_user_created_idx',
            'airtime_topups_status_created_idx',
            'airtime_topups_provider_reference_idx',
        ]);
        $this->dropOperationalIndexes('gift_card_orders', [
            'gift_card_orders_user_created_idx',
            'gift_card_orders_status_created_idx',
            'gift_card_orders_provider_reference_idx',
        ]);
        $this->dropOperationalIndexes('bill_payments', [
            'bill_payments_user_created_idx',
            'bill_payments_status_created_idx',
        ]);
        $this->dropOperationalIndexes('mfs_transfers', [
            'mfs_transfers_user_created_idx',
            'mfs_transfers_status_created_idx',
            'mfs_transfers_provider_reference_idx',
        ]);
        $this->dropOperationalIndexes('cash_out_requests', [
            'cash_out_requests_user_created_idx',
            'cash_out_requests_status_created_idx',
            'cash_out_requests_provider_reference_idx',
        ]);
        $this->dropOperationalIndexes('loan_repayments', [
            'loan_repayments_user_created_idx',
            'loan_repayments_status_created_idx',
        ]);
        $this->dropOperationalIndexes('loans', [
            'loans_user_created_idx',
            'loans_status_created_idx',
        ]);

        if (Schema::hasTable('api_idempotency_keys')) {
            Schema::table('api_idempotency_keys', function (Blueprint $table) {
                $table->dropIndex('api_idempotency_keys_completed_expires_idx');
                $table->dropIndex('api_idempotency_keys_expires_idx');
            });
        }

        Schema::dropIfExists('reconciliation_issues');
        Schema::dropIfExists('financial_operation_audits');
    }

    /**
     * @param  array<int, array<int, string>>  $indexes
     */
    private function addOperationalIndexes(string $tableName, array $indexes): void
    {
        if (! Schema::hasTable($tableName)) {
            return;
        }

        Schema::table($tableName, function (Blueprint $table) use ($indexes) {
            foreach ($indexes as $index) {
                if (count($index) === 3) {
                    [$columnOne, $columnTwo, $name] = $index;
                    $table->index([$columnOne, $columnTwo], $name);

                    continue;
                }

                [$column, $name] = $index;
                $table->index([$column], $name);
            }
        });
    }

    /**
     * @param  array<int, string>  $indexNames
     */
    private function dropOperationalIndexes(string $tableName, array $indexNames): void
    {
        if (! Schema::hasTable($tableName)) {
            return;
        }

        Schema::table($tableName, function (Blueprint $table) use ($indexNames) {
            foreach ($indexNames as $indexName) {
                $table->dropIndex($indexName);
            }
        });
    }
};
