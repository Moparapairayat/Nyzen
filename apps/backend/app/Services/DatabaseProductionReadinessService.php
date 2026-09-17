<?php

namespace App\Services;

use App\Models\Loan;
use App\Models\ReconciliationIssue;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Schema;

class DatabaseProductionReadinessService
{
    /**
     * @return array<string, mixed>
     */
    public function assess(): array
    {
        $checkedAt = now();

        $schema = $this->schemaChecks();
        $integrity = $this->integrityChecks();
        $pii = $this->piiChecks();

        $blockers = array_values(array_filter([
            ...$schema['blockers'],
            ...$integrity['blockers'],
            ...$pii['blockers'],
        ]));

        $warnings = array_values(array_filter([
            ...$schema['warnings'],
            ...$integrity['warnings'],
            ...$pii['warnings'],
        ]));

        return [
            'checked_at' => $checkedAt->toIso8601String(),
            'passed' => $blockers === [],
            'blockers' => $blockers,
            'warnings' => $warnings,
            'sections' => [
                'schema' => $schema['metrics'],
                'integrity' => $integrity['metrics'],
                'pii' => $pii['metrics'],
            ],
            'summary' => [
                'blocker_count' => count($blockers),
                'warning_count' => count($warnings),
                'pending_migrations' => count($schema['metrics']['pending_migrations'] ?? []),
                'open_reconciliation_issues' => (int) ($integrity['metrics']['reconciliation']['total_open'] ?? 0),
                'missing_operational_rows' => (int) ($integrity['metrics']['missing_operational_rows_total'] ?? 0),
                'orphan_operational_rows' => (int) ($integrity['metrics']['orphan_operational_rows_total'] ?? 0),
                'pii_gap_rows' => (int) ($pii['metrics']['pii_gap_rows_total'] ?? 0),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function schemaChecks(): array
    {
        $blockers = [];
        $warnings = [];

        $missingTables = collect($this->requiredTables())
            ->reject(fn (string $table): bool => Schema::hasTable($table))
            ->values()
            ->all();

        if ($missingTables !== []) {
            $blockers[] = [
                'code' => 'missing_tables',
                'message' => 'Critical database tables are missing.',
                'context' => ['tables' => $missingTables],
            ];
        }

        $pendingMigrations = $this->pendingMigrations();
        if ($pendingMigrations !== []) {
            $blockers[] = [
                'code' => 'pending_migrations',
                'message' => 'There are pending migrations that have not been applied.',
                'context' => ['migrations' => $pendingMigrations],
            ];
        }

        $missingIndexes = $this->missingRequiredIndexes();
        if ($missingIndexes !== []) {
            $blockers[] = [
                'code' => 'missing_indexes',
                'message' => 'Critical database indexes are missing.',
                'context' => ['indexes' => $missingIndexes],
            ];
        }

        return [
            'blockers' => $blockers,
            'warnings' => $warnings,
            'metrics' => [
                'missing_tables' => $missingTables,
                'pending_migrations' => $pendingMigrations,
                'missing_indexes' => $missingIndexes,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function integrityChecks(): array
    {
        $blockers = [];
        $warnings = [];

        $reconciliation = $this->openReconciliationIssues();
        if ($reconciliation['total_open'] > 0) {
            $blockers[] = [
                'code' => 'open_reconciliation_issues',
                'message' => 'Operational reconciliation issues are still open.',
                'context' => $reconciliation,
            ];
        }

        $missingOperationalRows = $this->missingOperationalRows();
        $missingOperationalRowsTotal = array_sum($missingOperationalRows);
        if ($missingOperationalRowsTotal > 0) {
            $blockers[] = [
                'code' => 'missing_operational_rows',
                'message' => 'Ledger transactions exist without matching operational rows.',
                'context' => $missingOperationalRows,
            ];
        }

        $orphanOperationalRows = $this->orphanOperationalRows();
        $orphanOperationalRowsTotal = array_sum($orphanOperationalRows);
        if ($orphanOperationalRowsTotal > 0) {
            $blockers[] = [
                'code' => 'orphan_operational_rows',
                'message' => 'Operational rows exist without matching ledger transactions.',
                'context' => $orphanOperationalRows,
            ];
        }

        $loansWithoutInstallments = $this->loansWithoutInstallments();
        if ($loansWithoutInstallments > 0) {
            $blockers[] = [
                'code' => 'loans_without_installments',
                'message' => 'Active or settled loans exist without installment schedules.',
                'context' => ['count' => $loansWithoutInstallments],
            ];
        }

        $duplicateReferences = $this->duplicateReferences();
        if ($duplicateReferences['total_duplicates'] > 0) {
            $blockers[] = [
                'code' => 'duplicate_references',
                'message' => 'Duplicate financial references were detected.',
                'context' => $duplicateReferences,
            ];
        }

        return [
            'blockers' => $blockers,
            'warnings' => $warnings,
            'metrics' => [
                'reconciliation' => $reconciliation,
                'missing_operational_rows' => $missingOperationalRows,
                'missing_operational_rows_total' => $missingOperationalRowsTotal,
                'orphan_operational_rows' => $orphanOperationalRows,
                'orphan_operational_rows_total' => $orphanOperationalRowsTotal,
                'loans_without_installments' => $loansWithoutInstallments,
                'duplicate_references' => $duplicateReferences,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function piiChecks(): array
    {
        $blockers = [];
        $warnings = [];

        $gaps = [];
        foreach ($this->piiMappings() as $mapping) {
            if (! Schema::hasTable($mapping['table'])) {
                continue;
            }

            $query = DB::table($mapping['table'])
                ->whereNotNull($mapping['base'])
                ->whereRaw("TRIM(CAST({$mapping['base']} AS CHAR)) <> ''");

            $query->where(function ($builder) use ($mapping) {
                foreach ($mapping['companions'] as $column) {
                    $builder->orWhereNull($column);
                }
            });

            $count = (int) $query->count();
            if ($count > 0) {
                $gaps[$mapping['table'].'.'.$mapping['base']] = $count;
            }
        }

        $gapTotal = array_sum($gaps);
        if ($gapTotal > 0) {
            $blockers[] = [
                'code' => 'pii_companion_gaps',
                'message' => 'Some sensitive rows are still missing encrypted/hash/masked companion values.',
                'context' => $gaps,
            ];
        }

        return [
            'blockers' => $blockers,
            'warnings' => $warnings,
            'metrics' => [
                'pii_gaps' => $gaps,
                'pii_gap_rows_total' => $gapTotal,
            ],
        ];
    }

    /**
     * @return array<string, int>
     */
    private function missingOperationalRows(): array
    {
        $counts = [];

        foreach ($this->operationalMappings() as $mapping) {
            if (! Schema::hasTable($mapping['table'])) {
                $counts[$mapping['type']] = -1;

                continue;
            }

            $counts[$mapping['type']] = (int) DB::table('transactions')
                ->leftJoin($mapping['table'], $mapping['table'].'.transaction_id', '=', 'transactions.id')
                ->where('transactions.type', $mapping['type'])
                ->whereNull($mapping['table'].'.id')
                ->count();
        }

        return $counts;
    }

    /**
     * @return array<string, int>
     */
    private function orphanOperationalRows(): array
    {
        $counts = [];

        foreach ($this->operationalMappings() as $mapping) {
            if (! Schema::hasTable($mapping['table'])) {
                $counts[$mapping['type']] = -1;

                continue;
            }

            $counts[$mapping['type']] = (int) DB::table($mapping['table'])
                ->leftJoin('transactions', 'transactions.id', '=', $mapping['table'].'.transaction_id')
                ->whereNotNull($mapping['table'].'.transaction_id')
                ->whereNull('transactions.id')
                ->count();
        }

        return $counts;
    }

    /**
     * @return array<string, mixed>
     */
    private function openReconciliationIssues(): array
    {
        $rows = ReconciliationIssue::query()
            ->selectRaw('severity, COUNT(*) as aggregate')
            ->whereNull('resolved_at')
            ->groupBy('severity')
            ->pluck('aggregate', 'severity');

        return [
            'total_open' => (int) $rows->sum(),
            'high' => (int) ($rows['high'] ?? 0),
            'medium' => (int) ($rows['medium'] ?? 0),
            'low' => (int) ($rows['low'] ?? 0),
        ];
    }

    private function loansWithoutInstallments(): int
    {
        if (! Schema::hasTable('loans') || ! Schema::hasTable('loan_installments')) {
            return 0;
        }

        return (int) Loan::query()
            ->whereIn('status', ['active', 'overdue', 'paid', 'closed'])
            ->whereDoesntHave('installments')
            ->count();
    }

    /**
     * @return array<string, mixed>
     */
    private function duplicateReferences(): array
    {
        $duplicates = DB::table('transactions')
            ->select('tx_ref', DB::raw('COUNT(*) as aggregate'))
            ->groupBy('tx_ref')
            ->havingRaw('COUNT(*) > 1')
            ->limit(25)
            ->get();

        return [
            'total_duplicates' => (int) $duplicates->count(),
            'sample_references' => $duplicates->pluck('tx_ref')->all(),
        ];
    }

    /**
     * @return array<int, string>
     */
    private function pendingMigrations(): array
    {
        if (! Schema::hasTable('migrations')) {
            return ['migrations table is missing'];
        }

        $ran = DB::table('migrations')
            ->pluck('migration')
            ->all();

        $migrationFiles = collect(File::files(database_path('migrations')))
            ->filter(fn ($file): bool => strtolower($file->getExtension()) === 'php')
            ->map(fn ($file): string => pathinfo($file->getFilename(), PATHINFO_FILENAME))
            ->sort()
            ->values()
            ->all();

        return array_values(array_diff($migrationFiles, $ran));
    }

    /**
     * @return array<int, array<string, string>>
     */
    private function missingRequiredIndexes(): array
    {
        $missing = [];

        foreach ($this->requiredIndexes() as $table => $indexes) {
            if (! Schema::hasTable($table)) {
                continue;
            }

            $present = $this->indexNames($table);
            foreach ($indexes as $index) {
                if (! in_array($index, $present, true)) {
                    $missing[] = [
                        'table' => $table,
                        'index' => $index,
                    ];
                }
            }
        }

        return $missing;
    }

    /**
     * @return array<int, string>
     */
    private function indexNames(string $table): array
    {
        $driver = DB::getDriverName();

        return match ($driver) {
            'mysql' => collect(DB::select("SHOW INDEX FROM `{$table}`"))
                ->map(fn ($row): string => (string) ($row->Key_name ?? ''))
                ->filter()
                ->unique()
                ->values()
                ->all(),
            'sqlite' => collect(DB::select("PRAGMA index_list('{$table}')"))
                ->map(fn ($row): string => (string) ($row->name ?? ''))
                ->filter()
                ->unique()
                ->values()
                ->all(),
            'pgsql' => collect(DB::select(
                'SELECT indexname FROM pg_indexes WHERE schemaname = current_schema() AND tablename = ?',
                [$table],
            ))
                ->map(fn ($row): string => (string) ($row->indexname ?? ''))
                ->filter()
                ->unique()
                ->values()
                ->all(),
            default => [],
        };
    }

    /**
     * @return array<string, array{table: string, type: string}>
     */
    private function operationalMappings(): array
    {
        return [
            'loan' => ['table' => 'loans', 'type' => 'loan'],
            'loan_repayment' => ['table' => 'loan_repayments', 'type' => 'loan_repayment'],
            'mfs' => ['table' => 'mfs_transfers', 'type' => 'mfs'],
            'bill_pay' => ['table' => 'bill_payments', 'type' => 'bill_pay'],
            'gift_card' => ['table' => 'gift_card_orders', 'type' => 'gift_card'],
            'airtime' => ['table' => 'airtime_topups', 'type' => 'airtime'],
            'education_fee' => ['table' => 'education_fee_payments', 'type' => 'education_fee'],
            'microfinance' => ['table' => 'microfinance_payments', 'type' => 'microfinance'],
            'donation' => ['table' => 'donation_payments', 'type' => 'donation'],
        ];
    }

    /**
     * @return array<int, array{table: string, base: string, companions: array<int, string>}>
     */
    private function piiMappings(): array
    {
        return [
            ['table' => 'mfs_transfers', 'base' => 'recipient_mobile', 'companions' => ['recipient_mobile_encrypted', 'recipient_mobile_hash', 'recipient_mobile_last4']],
            ['table' => 'bill_payments', 'base' => 'account_number', 'companions' => ['account_number_encrypted', 'account_number_hash', 'account_number_last4']],
            ['table' => 'gift_card_orders', 'base' => 'recipient_email', 'companions' => ['recipient_email_encrypted', 'recipient_email_hash', 'recipient_email_masked']],
            ['table' => 'airtime_topups', 'base' => 'recipient_mobile', 'companions' => ['recipient_mobile_encrypted', 'recipient_mobile_hash', 'recipient_mobile_last4']],
            ['table' => 'education_fee_payments', 'base' => 'student_identifier', 'companions' => ['student_identifier_encrypted', 'student_identifier_hash', 'student_identifier_last4']],
            ['table' => 'microfinance_payments', 'base' => 'member_identifier', 'companions' => ['member_identifier_encrypted', 'member_identifier_hash', 'member_identifier_last4']],
            ['table' => 'microfinance_payments', 'base' => 'registered_mobile', 'companions' => ['registered_mobile_encrypted', 'registered_mobile_hash', 'registered_mobile_last4']],
            ['table' => 'donation_payments', 'base' => 'donor_email', 'companions' => ['donor_email_encrypted', 'donor_email_hash', 'donor_email_masked']],
            ['table' => 'bank_beneficiaries', 'base' => 'account_number', 'companions' => ['account_number_encrypted', 'account_number_hash', 'account_number_last4']],
            ['table' => 'user_bank_accounts', 'base' => 'account_number', 'companions' => ['account_number_encrypted', 'account_number_hash', 'account_number_last4']],
            ['table' => 'savings_plans', 'base' => 'account_number', 'companions' => ['account_number_encrypted', 'account_number_hash', 'account_number_last4']],
        ];
    }

    /**
     * @return array<int, string>
     */
    private function requiredTables(): array
    {
        return [
            'migrations',
            'users',
            'wallets',
            'transactions',
            'api_idempotency_keys',
            'user_app_preferences',
            'user_notifications',
            'user_notification_settings',
            'user_device_tokens',
            'user_security_settings',
            'user_privacy_preferences',
            'kyc_submissions',
            'countries',
            'provider_settings',
            'service_catalog_items',
            'request_moneys',
            'recipient_favorites',
            'support_tickets',
            'support_ticket_attachments',
            'support_ticket_replies',
            'username_policies',
            'username_reservations',
            'transaction_pin_policies',
            'app_module_settings',
            'app_faqs',
            'app_policies',
            'home_screen_settings',
            'registration_success_settings',
            'bank_beneficiaries',
            'user_bank_accounts',
            'virtual_cards',
            'virtual_card_transactions',
            'crypto_wallets',
            'crypto_balances',
            'crypto_addresses',
            'crypto_transactions',
            'remittance_beneficiaries',
            'remittance_quotes',
            'remittance_status_logs',
            'savings_plans',
            'savings_plan_events',
            'investment_positions',
            'investment_position_events',
            'benefit_offers',
            'benefit_coupons',
            'benefit_offer_user_states',
            'benefit_coupon_user_states',
            'reward_events',
            'financial_operation_audits',
            'reconciliation_issues',
            'loans',
            'loan_installments',
            'loan_repayments',
            'mfs_transfers',
            'bill_payments',
            'gift_card_orders',
            'airtime_topups',
            'education_fee_payments',
            'microfinance_payments',
            'donation_payments',
        ];
    }

    /**
     * @return array<string, array<int, string>>
     */
    private function requiredIndexes(): array
    {
        return [
            'transactions' => [
                'transactions_tx_ref_unique',
                'transactions_user_created_idx',
                'transactions_user_type_created_idx',
                'transactions_status_created_idx',
            ],
            'user_notifications' => [
                'user_notifications_user_created_idx',
            ],
            'reward_events' => [
                'reward_events_source_index',
            ],
        ];
    }
}
