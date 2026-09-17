<?php

namespace App\Services;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class TransactionReportingService
{
    /**
     * @var array<string, bool>
     */
    private static array $tableAvailability = [];

    public function __construct(
        private readonly TransactionTaxonomyService $taxonomy,
        private readonly PiiProtectionService $pii,
    ) {}

    public function applySearchFilter(Builder $query, string $search, bool $includeCurrency = false): void
    {
        $rawNeedle = trim($search);
        if ($rawNeedle === '') {
            return;
        }

        $needle = strtolower($rawNeedle);
        $like = '%'.$needle.'%';

        $query->where(function (Builder $builder) use ($rawNeedle, $like, $includeCurrency): void {
            $builder->whereRaw('LOWER(tx_ref) LIKE ?', [$like])
                ->orWhereRaw('LOWER(type) LIKE ?', [$like])
                ->orWhereRaw('LOWER(status) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(description, "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.note")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.counterparty.name")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.counterparty.username")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.counterparty.mobile")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.campaign_name")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.recipient_name")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.partner_name")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.operator_name")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.institution")), "")) LIKE ?', [$like])
                ->orWhereRaw('LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(meta, "$.bank_name")), "")) LIKE ?', [$like]);

            if ($includeCurrency) {
                $builder->orWhereRaw('LOWER(currency) LIKE ?', [$like]);
            }

            $this->applyOperationalSearch($builder, $rawNeedle, $like);
        });
    }

    private function applyOperationalSearch(Builder $builder, string $needle, string $like): void
    {
        $phoneHash = $this->pii->phoneHash($needle);
        $identifierHash = $this->pii->identifierHash($needle);
        $emailHash = $this->pii->emailHash($needle);

        $this->orWhereExistsOnType($builder, 'mfs', 'mfs_transfers', [
            'provider',
            'provider_reference',
            'recipient_name',
            'recipient_mobile',
            'purpose',
            'reference',
        ], $like, [
            'recipient_mobile_hash' => $phoneHash,
        ]);

        $this->orWhereExistsOnType($builder, 'bill_pay', 'bill_payments', [
            'category',
            'biller_id',
            'biller_name',
            'account_number',
            'customer_name',
            'billing_month',
            'reference',
        ], $like, [
            'account_number_hash' => $identifierHash,
        ]);

        $this->orWhereExistsOnType($builder, 'gift_card', 'gift_card_orders', [
            'provider',
            'provider_reference',
            'product_id',
            'product_name',
            'brand_name',
            'category_name',
            'recipient_name',
            'recipient_email',
            'reference',
        ], $like, [
            'recipient_email_hash' => $emailHash,
        ]);

        $this->orWhereExistsOnType($builder, 'airtime', 'airtime_topups', [
            'provider',
            'provider_reference',
            'country_code',
            'operator_id',
            'operator_name',
            'recipient_mobile',
            'recipient_name',
            'reference',
        ], $like, [
            'recipient_mobile_hash' => $phoneHash,
        ]);

        $this->orWhereExistsOnType($builder, 'education_fee', 'education_fee_payments', [
            'institution_id',
            'institution_name',
            'student_name',
            'student_identifier',
            'fee_type',
            'reference',
        ], $like, [
            'student_identifier_hash' => $identifierHash,
        ]);

        $this->orWhereExistsOnType($builder, 'microfinance', 'microfinance_payments', [
            'institution_id',
            'institution_name',
            'member_name',
            'member_identifier',
            'registered_mobile',
            'branch_name',
            'reference',
        ], $like, [
            'member_identifier_hash' => $identifierHash,
            'registered_mobile_hash' => $phoneHash,
        ]);

        $this->orWhereExistsOnType($builder, 'donation', 'donation_payments', [
            'campaign_id',
            'campaign_name',
            'cause',
            'donor_name',
            'donor_email',
            'reference',
        ], $like, [
            'donor_email_hash' => $emailHash,
        ]);

        $this->orWhereExistsOnType($builder, 'loan', 'loans', [
            'reference',
            'offer_id',
            'offer_label',
            'status',
        ], $like);

        $this->orWhereExistsOnType($builder, 'loan_repayment', 'loan_repayments', [
            'reference',
            'mode',
            'status',
        ], $like);
    }

    /**
     * @param  list<string>  $columns
     */
    private function orWhereExistsOnType(Builder $builder, string $type, string $table, array $columns, string $like, array $hashMatches = []): void
    {
        if (! $this->hasTable($table)) {
            return;
        }

        $builder->orWhere(function (Builder $query) use ($type, $table, $columns, $like, $hashMatches): void {
            $query->where('type', $type)
                ->whereExists(function ($subQuery) use ($table, $columns, $like, $hashMatches): void {
                    $subQuery->selectRaw('1')
                        ->from($table)
                        ->whereColumn($table.'.transaction_id', 'transactions.id')
                        ->where(function ($matchQuery) use ($table, $columns, $like, $hashMatches): void {
                            foreach ($columns as $index => $column) {
                                $method = $index === 0 ? 'whereRaw' : 'orWhereRaw';
                                $matchQuery->{$method}(
                                    'LOWER(COALESCE('.$table.'.'.$column.', "")) LIKE ?',
                                    [$like],
                                );
                            }

                            foreach ($hashMatches as $column => $value) {
                                if ($value === null) {
                                    continue;
                                }

                                $matchQuery->orWhere($table.'.'.$column, $value);
                            }
                        });
                });
        });
    }

    private function hasTable(string $table): bool
    {
        if (! array_key_exists($table, self::$tableAvailability)) {
            self::$tableAvailability[$table] = Schema::hasTable($table);
        }

        return self::$tableAvailability[$table];
    }

    /**
     * @return array<string, mixed>
     */
    public function operationalBreakdownForUser(int $userId, ?Carbon $start = null, ?Carbon $end = null): array
    {
        $features = [];
        $totals = [
            'records' => 0,
            'pending' => 0,
            'processing' => 0,
            'successful' => 0,
            'failed' => 0,
            'other' => 0,
        ];

        foreach ($this->operationalMappings() as $mapping) {
            $table = $mapping['table'];
            if (! $this->hasTable($table)) {
                continue;
            }

            $baseQuery = DB::table($table)->where('user_id', $userId);
            if ($start instanceof Carbon && $end instanceof Carbon) {
                $baseQuery->whereBetween('created_at', [$start, $end]);
            }

            $count = (clone $baseQuery)->count();
            if ($count < 1) {
                continue;
            }

            $latestAt = (clone $baseQuery)->max('created_at');
            $statusCounts = (clone $baseQuery)
                ->selectRaw('LOWER(COALESCE(status, "")) as normalized_status, COUNT(*) as aggregate')
                ->groupBy('normalized_status')
                ->pluck('aggregate', 'normalized_status')
                ->map(fn ($value): int => (int) $value)
                ->all();

            $buckets = $this->statusBuckets($statusCounts);
            $features[] = [
                'type' => $mapping['type'],
                'label' => $this->taxonomy->titleForType($mapping['type']),
                'count' => (int) $count,
                'latest_at' => $latestAt !== null ? Carbon::parse((string) $latestAt)->toIso8601String() : null,
                'statuses' => $statusCounts,
                'buckets' => $buckets,
            ];

            foreach (array_keys($totals) as $bucket) {
                $totals[$bucket] += (int) ($bucket === 'records' ? $count : ($buckets[$bucket] ?? 0));
            }
        }

        usort(
            $features,
            fn (array $left, array $right): int => ($right['count'] <=> $left['count'])
                ?: strcmp((string) ($right['latest_at'] ?? ''), (string) ($left['latest_at'] ?? '')),
        );

        return [
            'features' => array_values($features),
            'totals' => $totals,
        ];
    }

    /**
     * @return list<array{type:string,table:string}>
     */
    private function operationalMappings(): array
    {
        return [
            ['type' => 'loan', 'table' => 'loans'],
            ['type' => 'loan_repayment', 'table' => 'loan_repayments'],
            ['type' => 'mfs', 'table' => 'mfs_transfers'],
            ['type' => 'bill_pay', 'table' => 'bill_payments'],
            ['type' => 'gift_card', 'table' => 'gift_card_orders'],
            ['type' => 'airtime', 'table' => 'airtime_topups'],
            ['type' => 'education_fee', 'table' => 'education_fee_payments'],
            ['type' => 'microfinance', 'table' => 'microfinance_payments'],
            ['type' => 'donation', 'table' => 'donation_payments'],
        ];
    }

    /**
     * @param  array<string, int>  $statusCounts
     * @return array<string, int>
     */
    private function statusBuckets(array $statusCounts): array
    {
        $buckets = [
            'pending' => 0,
            'processing' => 0,
            'successful' => 0,
            'failed' => 0,
            'other' => 0,
        ];

        foreach ($statusCounts as $status => $count) {
            $normalized = strtolower(trim((string) $status));
            if ($normalized === '') {
                $buckets['other'] += $count;

                continue;
            }

            if (str_contains($normalized, 'pending') || str_contains($normalized, 'review') || str_contains($normalized, 'initiated')) {
                $buckets['pending'] += $count;

                continue;
            }

            if (str_contains($normalized, 'process')) {
                $buckets['processing'] += $count;

                continue;
            }

            if (
                str_contains($normalized, 'success')
                || str_contains($normalized, 'complete')
                || str_contains($normalized, 'deliver')
                || str_contains($normalized, 'issued')
                || str_contains($normalized, 'active')
                || str_contains($normalized, 'paid')
                || str_contains($normalized, 'matured')
                || str_contains($normalized, 'redeemed')
            ) {
                $buckets['successful'] += $count;

                continue;
            }

            if (
                str_contains($normalized, 'fail')
                || str_contains($normalized, 'reject')
                || str_contains($normalized, 'cancel')
                || str_contains($normalized, 'error')
                || str_contains($normalized, 'return')
                || str_contains($normalized, 'reverse')
                || str_contains($normalized, 'suspend')
                || str_contains($normalized, 'due')
                || str_contains($normalized, 'overdue')
                || str_contains($normalized, 'closed')
            ) {
                $buckets['failed'] += $count;

                continue;
            }

            $buckets['other'] += $count;
        }

        return $buckets;
    }
}
