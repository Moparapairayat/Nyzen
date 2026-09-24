<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\User;
use App\Models\UserAppPreference;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Validation\ValidationException;

class StatementService
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly ResendMailService $mailService,
        private readonly UserNotificationService $notifications,
        private readonly TransactionTaxonomyService $taxonomy,
        private readonly TransactionContextService $transactionContext,
        private readonly TransactionReportingService $transactionReporting,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function getPreferences(User $user): array
    {
        return $this->formatPreferences($this->preferencesFor($user), $user);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function buildStatement(User $user, array $filters): array
    {
        $preferences = $this->preferencesFor($user);
        $displayCurrency = strtoupper((string) ($filters['display_currency'] ?? $preferences->currency ?? 'USD'));
        $displayCurrency = $this->walletFlow->resolveCurrency($user, $displayCurrency);
        $period = $this->resolvePeriod($filters);

        $baseQuery = Transaction::query()
            ->where('user_id', $user->id)
            ->whereBetween('created_at', [$period['start'], $period['end']]);

        $entryQuery = clone $baseQuery;
        $this->applyEntryFilters($entryQuery, $filters);

        $order = strtolower(trim((string) ($filters['order'] ?? 'latest')));
        if ($order === 'oldest') {
            $entryQuery->orderBy('created_at')->orderBy('id');
        } else {
            $entryQuery->orderByDesc('created_at')->orderByDesc('id');
        }

        $page = max((int) ($filters['page'] ?? 1), 1);
        $limit = min(max((int) ($filters['limit'] ?? 20), 1), 100);

        $entryPaginator = $entryQuery->paginate($limit, ['*'], 'page', $page);
        $periodRows = (clone $baseQuery)
            ->orderBy('created_at')
            ->orderBy('id')
            ->get();

        $summary = $this->buildSummary($user, $periodRows, $displayCurrency, $period['end']);
        $mergedMetaMap = $this->transactionContext->mergedMetaMap($entryPaginator->items());
        $entries = collect($entryPaginator->items())
            ->filter(fn ($row): bool => $row instanceof Transaction)
            ->map(fn (Transaction $tx): array => $this->serializeEntry($tx, $displayCurrency, $mergedMetaMap[$tx->id] ?? null))
            ->values()
            ->all();

        return [
            'summary' => [
                ...$summary,
                'period' => $period['type'],
                'period_label' => $period['label'],
                'period_key' => $period['key'],
                'period_start' => $period['start']->toIso8601String(),
                'period_end' => $period['end']->toIso8601String(),
            ],
            'operational_breakdown' => $this->transactionReporting->operationalBreakdownForUser(
                $user->id,
                $period['start'],
                $period['end'],
            ),
            'entries' => $entries,
            'periods' => $this->buildRecentPeriods($user, $displayCurrency, $period['key']),
            'delivery_preferences' => $this->formatPreferences($preferences, $user),
            'applied' => [
                'period' => $period['type'],
                'month' => $period['start']->month,
                'year' => $period['start']->year,
                'from' => $period['start']->toDateString(),
                'to' => $period['end']->toDateString(),
                'direction' => strtolower((string) ($filters['direction'] ?? 'all')),
                'category' => strtolower((string) ($filters['category'] ?? 'all')),
                'status' => strtolower((string) ($filters['status'] ?? 'all')),
                'search' => trim((string) ($filters['search'] ?? '')),
                'order' => $order === 'oldest' ? 'oldest' : 'latest',
                'display_currency' => $displayCurrency,
            ],
            'pagination' => [
                'current_page' => $entryPaginator->currentPage(),
                'last_page' => $entryPaginator->lastPage(),
                'per_page' => $entryPaginator->perPage(),
                'total' => $entryPaginator->total(),
                'has_more' => $entryPaginator->hasMorePages(),
            ],
        ];
    }

    /**
     * @param  array<string, mixed>  $input
     * @return array<string, mixed>
     */
    public function updatePreferences(User $user, array $input): array
    {
        $preferences = $this->preferencesFor($user);
        $updates = [];

        if (array_key_exists('statement_email', $input)) {
            $value = trim((string) ($input['statement_email'] ?? ''));
            $updates['statement_email'] = $value !== ''
                ? strtolower($value)
                : (trim((string) $user->email) !== '' ? strtolower((string) $user->email) : null);
        }

        if (array_key_exists('statement_auto_send', $input)) {
            $updates['statement_auto_send'] = (bool) $input['statement_auto_send'];
        }

        if ($updates !== []) {
            $preferences->update($updates);
        }

        return $this->formatPreferences($preferences->fresh(), $user);
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return array<string, mixed>
     */
    public function emailStatement(User $user, array $filters): array
    {
        $preferences = $this->preferencesFor($user);
        $targetEmail = trim((string) ($filters['email'] ?? $preferences->statement_email ?? $user->email ?? ''));
        if ($targetEmail === '') {
            throw ValidationException::withMessages([
                'email' => ['A statement delivery email is required.'],
            ]);
        }

        $statement = $this->buildStatement($user, [
            ...$filters,
            'page' => 1,
            'limit' => 12,
            'order' => 'latest',
        ]);

        $this->mailService->sendStatementSummary(
            $targetEmail,
            trim((string) ($user->firstname ?: $user->name ?: 'User')),
            $statement['summary'] ?? [],
            is_array($statement['entries'] ?? null) ? $statement['entries'] : [],
        );

        $preferences->update([
            'statement_email' => strtolower($targetEmail),
        ]);

        $periodLabel = trim((string) (($statement['summary']['period_label'] ?? 'Statement')));
        $this->notifications->notify(
            $user,
            'Statement emailed',
            "{$periodLabel} was sent to {$targetEmail}.",
            [
                'category' => 'system',
                'type' => 'statement_email',
                'email' => strtolower($targetEmail),
                'period_label' => $periodLabel,
            ],
            [
                'category' => 'system',
                'type' => 'statement_email',
                'send_push' => false,
                'send_email' => false,
            ],
        );

        return [
            'sent' => true,
            'email' => strtolower($targetEmail),
            'period_label' => $periodLabel,
            'preferences' => $this->formatPreferences($preferences->fresh(), $user),
        ];
    }

    /**
     * @return array<string, int>
     */
    /**
     * Tells everyone who used their wallet last month that the month's statement is ready,
     * with a tap that opens it in the app. Each person hears once per month.
     *
     * @return array{processed:int,notified:int,skipped:int}
     */
    public function notifyStatementsReady(int $limit = 2000): array
    {
        $targetMonth = now()->subMonthNoOverflow()->startOfMonth();
        $periodKey = $targetMonth->format('Y-m');
        $monthName = $targetMonth->format('F');

        $userIds = Transaction::query()
            ->whereBetween('created_at', [$targetMonth, $targetMonth->copy()->endOfMonth()])
            ->distinct()
            ->limit(max($limit, 1))
            ->pluck('user_id');

        $stats = ['processed' => 0, 'notified' => 0, 'skipped' => 0];

        User::query()
            ->whereIn('id', $userIds)
            ->chunkById(200, function ($users) use (&$stats, $periodKey, $monthName, $targetMonth): void {
                foreach ($users as $user) {
                    $stats['processed']++;
                    if (! Cache::add(sprintf('statement-ready:%d:%s', $user->id, $periodKey), true, now()->addDays(40))) {
                        $stats['skipped']++;

                        continue;
                    }

                    $this->notifications->notify(
                        $user,
                        "Your {$monthName} statement is ready",
                        'See where your money went and download it as a PDF.',
                        $this->statementLinkMeta($targetMonth, 'statement_ready'),
                        [
                            'category' => 'system',
                            'type' => 'statement_ready',
                            'send_push' => true,
                            'send_email' => false,
                        ],
                    );
                    $stats['notified']++;
                }
            });

        return $stats;
    }

    /**
     * What the app needs to open a month's statement from a notification.
     *
     * @return array<string, mixed>
     */
    private function statementLinkMeta(Carbon $month, string $type): array
    {
        return [
            'category' => 'system',
            'type' => $type,
            'period' => $month->format('Y-m'),
            'screen' => 'StatementScreen',
            'params' => [
                'month' => (int) $month->month,
                'year' => (int) $month->year,
            ],
        ];
    }

    public function sendScheduledMonthlyStatements(int $limit = 500): array
    {
        $targetMonth = now()->subMonthNoOverflow()->startOfMonth();
        $periodKey = $targetMonth->format('Y-m');

        $preferences = UserAppPreference::query()
            ->with('user')
            ->where('statement_auto_send', true)
            ->where(function (Builder $builder) use ($periodKey): void {
                $builder->whereNull('statement_last_sent_period')
                    ->orWhere('statement_last_sent_period', '!=', $periodKey);
            })
            ->orderBy('id')
            ->limit(max($limit, 1))
            ->get();

        $stats = [
            'processed' => 0,
            'sent' => 0,
            'skipped' => 0,
            'failed' => 0,
        ];

        foreach ($preferences as $preference) {
            $stats['processed']++;
            $user = $preference->user;
            if (! $user instanceof User) {
                $stats['skipped']++;

                continue;
            }

            $lock = Cache::lock(sprintf('statement-email:%d:%s', $preference->id, $periodKey), 120);
            if (! $lock->get()) {
                $stats['skipped']++;

                continue;
            }

            try {
                $email = trim((string) ($preference->statement_email ?? $user->email ?? ''));
                if ($email === '') {
                    $stats['skipped']++;

                    continue;
                }

                $statement = $this->buildStatement($user, [
                    'period' => 'monthly',
                    'month' => $targetMonth->month,
                    'year' => $targetMonth->year,
                    'display_currency' => strtoupper((string) ($preference->currency ?: 'USD')),
                    'page' => 1,
                    'limit' => 12,
                ]);

                $this->mailService->sendStatementSummary(
                    $email,
                    trim((string) ($user->firstname ?: $user->name ?: 'User')),
                    $statement['summary'] ?? [],
                    is_array($statement['entries'] ?? null) ? $statement['entries'] : [],
                );

                $preference->update([
                    'statement_last_sent_period' => $periodKey,
                ]);

                $periodLabel = trim((string) (($statement['summary']['period_label'] ?? 'Statement')));
                $this->notifications->notify(
                    $user,
                    'Monthly statement sent',
                    "{$periodLabel} was emailed to {$email}.",
                    array_merge($this->statementLinkMeta($targetMonth, 'statement_email'), [
                        'email' => strtolower($email),
                        'period_label' => $periodLabel,
                    ]),
                    [
                        'category' => 'system',
                        'type' => 'statement_email',
                        'send_push' => false,
                        'send_email' => false,
                    ],
                );

                $stats['sent']++;
            } catch (\Throwable) {
                $stats['failed']++;
            } finally {
                optional($lock)->release();
            }
        }

        return $stats;
    }

    private function preferencesFor(User $user): UserAppPreference
    {
        return UserAppPreference::query()->firstOrCreate(
            ['user_id' => $user->id],
            [
                'currency' => 'USD',
                'theme' => 'system',
                'language' => 'en',
                'balance_hidden' => false,
                'haptics_enabled' => true,
                'statement_email' => trim((string) $user->email) !== '' ? strtolower((string) $user->email) : null,
                'statement_auto_send' => false,
            ],
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function resolvePeriod(array $filters): array
    {
        $periodType = strtolower(trim((string) ($filters['period'] ?? 'monthly')));
        if ($periodType === 'custom') {
            $start = Carbon::parse((string) $filters['from'])->startOfDay();
            $end = Carbon::parse((string) $filters['to'])->endOfDay();

            return [
                'type' => 'custom',
                'key' => sprintf('%s:%s', $start->toDateString(), $end->toDateString()),
                'label' => sprintf('%s - %s', $start->format('d M Y'), $end->format('d M Y')),
                'start' => $start,
                'end' => $end,
            ];
        }

        $month = max(min((int) ($filters['month'] ?? now()->month), 12), 1);
        $year = max(min((int) ($filters['year'] ?? now()->year), 2100), 2020);
        $start = now()->setDate($year, $month, 1)->startOfDay();
        $end = (clone $start)->endOfMonth()->endOfDay();

        return [
            'type' => 'monthly',
            'key' => $start->format('Y-m'),
            'label' => $start->format('F Y'),
            'start' => $start,
            'end' => $end,
        ];
    }

    /**
     * @param  Builder<Transaction>  $query
     * @param  array<string, mixed>  $filters
     */
    private function applyEntryFilters(Builder $query, array $filters): void
    {
        $direction = strtolower(trim((string) ($filters['direction'] ?? 'all')));
        if (in_array($direction, ['credit', 'debit'], true)) {
            $query->where('direction', $direction);
        }

        $category = strtolower(trim((string) ($filters['category'] ?? 'all')));
        if ($category !== '' && $category !== 'all') {
            $types = $this->typesForCategory($category);
            if ($types !== []) {
                $query->whereIn('type', $types);
            }
        }

        $status = strtolower(trim((string) ($filters['status'] ?? 'all')));
        if ($status !== '' && $status !== 'all') {
            if ($status === 'pending') {
                $query->where(function (Builder $builder): void {
                    $builder->whereRaw('LOWER(status) LIKE ?', ['%pending%'])
                        ->orWhereRaw('LOWER(status) LIKE ?', ['%review%'])
                        ->orWhereRaw('LOWER(status) LIKE ?', ['%process%'])
                        ->orWhereRaw('LOWER(status) LIKE ?', ['%initiated%']);
                });
            } elseif ($status === 'failed') {
                $query->where(function (Builder $builder): void {
                    $builder->whereRaw('LOWER(status) LIKE ?', ['%fail%'])
                        ->orWhereRaw('LOWER(status) LIKE ?', ['%reject%'])
                        ->orWhereRaw('LOWER(status) LIKE ?', ['%cancel%'])
                        ->orWhereRaw('LOWER(status) LIKE ?', ['%error%']);
                });
            } elseif ($status === 'completed') {
                $query->where(function (Builder $builder): void {
                    $builder->whereRaw('LOWER(status) NOT LIKE ?', ['%pending%'])
                        ->whereRaw('LOWER(status) NOT LIKE ?', ['%review%'])
                        ->whereRaw('LOWER(status) NOT LIKE ?', ['%process%'])
                        ->whereRaw('LOWER(status) NOT LIKE ?', ['%initiated%'])
                        ->whereRaw('LOWER(status) NOT LIKE ?', ['%fail%'])
                        ->whereRaw('LOWER(status) NOT LIKE ?', ['%reject%'])
                        ->whereRaw('LOWER(status) NOT LIKE ?', ['%cancel%'])
                        ->whereRaw('LOWER(status) NOT LIKE ?', ['%error%']);
                });
            } else {
                $query->whereRaw('LOWER(status) = ?', [$status]);
            }
        }

        $search = strtolower(trim((string) ($filters['search'] ?? '')));
        if ($search !== '') {
            $this->transactionReporting->applySearchFilter($query, $search);
        }
    }

    /**
     * @param  Collection<int, Transaction>  $periodRows
     * @return array<string, mixed>
     */
    private function buildSummary(User $user, Collection $periodRows, string $displayCurrency, Carbon $periodEnd): array
    {
        $credit = 0.0;
        $debit = 0.0;

        foreach ($periodRows as $transaction) {
            if (! $transaction instanceof Transaction || ! $this->transactionAffectsBalance($transaction)) {
                continue;
            }

            $converted = $this->walletFlow->convertAmount(
                abs((float) $transaction->net_amount),
                (string) $transaction->currency,
                $displayCurrency,
            );

            if (strtolower((string) $transaction->direction) === 'debit') {
                $debit += $converted;
            } else {
                $credit += $converted;
            }
        }

        $currentTotal = (float) ($this->walletFlow->summarizeWallets($user, $displayCurrency)['total_balance'] ?? 0);
        $afterEndNet = $this->netFlowAfterDate($user, $periodEnd, $displayCurrency);
        $closingBalance = round($currentTotal - $afterEndNet, 2);
        $openingBalance = round($closingBalance - ($credit - $debit), 2);

        return [
            'display_currency' => $displayCurrency,
            'opening_balance' => round($openingBalance, 2),
            'closing_balance' => round($closingBalance, 2),
            'current_balance' => round($currentTotal, 2),
            'total_credit_amount' => round($credit, 2),
            'total_debit_amount' => round($debit, 2),
            'total_transaction_amount' => round($credit + $debit, 2),
            'total_transaction_count' => $periodRows->count(),
            'net_flow' => round($credit - $debit, 2),
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function buildRecentPeriods(User $user, string $displayCurrency, string $activeKey, int $count = 6): array
    {
        $periods = [];

        for ($index = 0; $index < $count; $index++) {
            $start = now()->startOfMonth()->subMonthsNoOverflow($index)->startOfDay();
            $end = (clone $start)->endOfMonth()->endOfDay();
            $rows = Transaction::query()
                ->where('user_id', $user->id)
                ->whereBetween('created_at', [$start, $end])
                ->get();

            $credit = 0.0;
            $debit = 0.0;
            foreach ($rows as $transaction) {
                if (! $transaction instanceof Transaction || ! $this->transactionAffectsBalance($transaction)) {
                    continue;
                }

                $converted = $this->walletFlow->convertAmount(
                    abs((float) $transaction->net_amount),
                    (string) $transaction->currency,
                    $displayCurrency,
                );

                if (strtolower((string) $transaction->direction) === 'debit') {
                    $debit += $converted;
                } else {
                    $credit += $converted;
                }
            }

            $periodKey = $start->format('Y-m');
            $periods[] = [
                'key' => $periodKey,
                'month' => $start->month,
                'year' => $start->year,
                'short_label' => $start->format('M'),
                'full_label' => $start->format('F Y'),
                'statement_ready' => true,
                'transaction_count' => $rows->count(),
                'credits' => round($credit, 2),
                'debits' => round($debit, 2),
                'net_flow' => round($credit - $debit, 2),
                'is_active' => $periodKey === $activeKey,
            ];
        }

        return $periods;
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeEntry(Transaction $transaction, string $displayCurrency, ?array $mergedMeta = null): array
    {
        $meta = $mergedMeta ?? $this->transactionContext->mergedMeta($transaction);
        $amount = $this->walletFlow->convertAmount(
            abs((float) $transaction->amount),
            (string) $transaction->currency,
            $displayCurrency,
        );
        $fee = $this->walletFlow->convertAmount(
            abs((float) $transaction->fee),
            (string) $transaction->currency,
            $displayCurrency,
        );
        $netAmount = $this->walletFlow->convertAmount(
            abs((float) $transaction->net_amount),
            (string) $transaction->currency,
            $displayCurrency,
        );
        $balanceSnapshot = $this->balanceSnapshotForDisplay($transaction, $meta, $displayCurrency);
        $detail = $this->detailDestinationFor($transaction, $meta);

        return [
            'id' => $transaction->id,
            'reference' => (string) $transaction->tx_ref,
            'direction' => (string) $transaction->direction,
            'amount' => round($amount, 2),
            'fee' => round($fee, 2),
            'net_amount' => round($netAmount, 2),
            'currency' => $displayCurrency,
            'original_amount' => (float) $transaction->amount,
            'original_fee' => (float) $transaction->fee,
            'original_net_amount' => (float) $transaction->net_amount,
            'original_currency' => (string) $transaction->currency,
            'type' => (string) $transaction->type,
            'status' => strtolower((string) $transaction->status),
            'status_text' => $this->normalizeStatusLabel((string) $transaction->status),
            'created_at' => optional($transaction->created_at)?->toIso8601String(),
            'title' => $this->titleForTransaction($transaction),
            'subtitle' => $this->subtitleForTransaction($transaction, $meta),
            'category' => $this->categoryForType((string) $transaction->type),
            'icon' => $this->iconForTransaction((string) $transaction->type, (string) $transaction->direction),
            'note' => $meta['note'] ?? $transaction->description,
            'pre_balance' => $balanceSnapshot['pre_balance'],
            'post_balance' => $balanceSnapshot['post_balance'],
            'balance_currency' => $displayCurrency,
            'detail_screen' => $detail['screen'],
            'detail_reference' => $detail['reference'],
        ];
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array{pre_balance:?float,post_balance:?float}
     */
    private function balanceSnapshotForDisplay(Transaction $transaction, array $meta, string $displayCurrency): array
    {
        $balanceCurrency = strtoupper((string) ($meta['wallet_balance_currency'] ?? $transaction->currency));
        $preBalance = $this->nullableAmount($meta['wallet_balance_before'] ?? ($meta['pre_balance'] ?? null));
        $postBalance = $this->nullableAmount($meta['wallet_balance_after'] ?? ($meta['post_balance'] ?? null));

        if ($preBalance !== null) {
            $preBalance = $this->walletFlow->convertAmount($preBalance, $balanceCurrency, $displayCurrency);
        }

        if ($postBalance !== null) {
            $postBalance = $this->walletFlow->convertAmount($postBalance, $balanceCurrency, $displayCurrency);
        }

        return [
            'pre_balance' => $preBalance !== null ? round($preBalance, 2) : null,
            'post_balance' => $postBalance !== null ? round($postBalance, 2) : null,
        ];
    }

    private function nullableAmount(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        return round((float) $value, 2);
    }

    private function transactionAffectsBalance(Transaction $transaction): bool
    {
        $status = strtolower(trim((string) $transaction->status));

        return ! str_contains($status, 'fail')
            && ! str_contains($status, 'reject')
            && ! str_contains($status, 'cancel')
            && ! str_contains($status, 'error');
    }

    private function netFlowAfterDate(User $user, Carbon $periodEnd, string $displayCurrency): float
    {
        $rows = Transaction::query()
            ->where('user_id', $user->id)
            ->where('created_at', '>', $periodEnd)
            ->get();

        $net = 0.0;
        foreach ($rows as $transaction) {
            if (! $transaction instanceof Transaction || ! $this->transactionAffectsBalance($transaction)) {
                continue;
            }

            $converted = $this->walletFlow->convertAmount(
                abs((float) $transaction->net_amount),
                (string) $transaction->currency,
                $displayCurrency,
            );

            $net += strtolower((string) $transaction->direction) === 'debit' ? -$converted : $converted;
        }

        return round($net, 2);
    }

    /**
     * @return list<string>
     */
    private function typesForCategory(string $category): array
    {
        return $this->taxonomy->typesForCategory($category);
    }

    private function categoryForType(string $type): string
    {
        return $this->taxonomy->categoryForType($type);
    }

    private function titleForTransaction(Transaction $transaction): string
    {
        return $this->taxonomy->titleForType((string) $transaction->type, (string) $transaction->direction);
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function subtitleForTransaction(Transaction $transaction, array $meta): string
    {
        $counterparty = is_array($meta['counterparty'] ?? null) ? $meta['counterparty'] : [];
        $type = strtolower(trim((string) $transaction->type));

        $candidates = match ($type) {
            'transfer' => [
                $counterparty['name'] ?? null,
                isset($counterparty['username']) ? '@'.ltrim((string) $counterparty['username'], '@') : null,
                $counterparty['mobile'] ?? null,
                $meta['note'] ?? null,
            ],
            'bank_transfer' => [
                $meta['account_name'] ?? null,
                $meta['bank_name'] ?? null,
            ],
            'remittance' => [
                $meta['recipient_name'] ?? null,
                $meta['corridor_country'] ?? null,
                $meta['delivery_method_label'] ?? null,
            ],
            'gift_card' => [
                $meta['brand_name'] ?? null,
                $meta['product_name'] ?? null,
                $meta['recipient_email'] ?? null,
            ],
            'donation' => [
                $meta['campaign_name'] ?? null,
                $meta['organization_name'] ?? null,
                $meta['cause'] ?? null,
            ],
            'mfs' => [
                $meta['provider_name'] ?? null,
                $meta['masked_account_number'] ?? null,
            ],
            'microfinance' => [
                $meta['member_name'] ?? null,
                $meta['provider_name'] ?? null,
            ],
            'education_fee' => [
                $meta['institution'] ?? null,
                $meta['student_id'] ?? null,
            ],
            'airtime' => [
                $meta['operator_name'] ?? null,
                $meta['phone_number'] ?? null,
            ],
            'loan', 'loan_repayment' => [
                $meta['offer_label'] ?? null,
                $meta['loan_label'] ?? null,
            ],
            'savings', 'savings_due_payment', 'savings_maturity' => [
                $meta['plan_name'] ?? null,
                $meta['partner_name'] ?? null,
            ],
            'investment', 'investment_return', 'investment_exit', 'investment_cancel', 'investment_maturity' => [
                $meta['offer_label'] ?? null,
                $meta['subtitle'] ?? null,
            ],
            default => [
                $meta['note'] ?? null,
                $transaction->description,
            ],
        };

        foreach ($candidates as $candidate) {
            if (! is_scalar($candidate)) {
                continue;
            }
            $value = trim((string) $candidate);
            if ($value !== '') {
                return $value;
            }
        }

        return trim((string) ($transaction->description ?? 'Wallet transaction')) ?: 'Wallet transaction';
    }

    private function iconForTransaction(string $type, string $direction): string
    {
        return $this->taxonomy->iconForType($type, $direction);
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array{screen:string,reference:string}
     */
    private function detailDestinationFor(Transaction $transaction, array $meta): array
    {
        $type = strtolower(trim((string) $transaction->type));

        if ($type === 'bank_transfer') {
            return ['screen' => 'BankTransferTransactionDetailsScreen', 'reference' => (string) $transaction->tx_ref];
        }
        if ($type === 'remittance') {
            return ['screen' => 'RemittanceTransactionDetailsScreen', 'reference' => (string) $transaction->tx_ref];
        }
        if ($type === 'donation') {
            return ['screen' => 'DonationTransactionDetailsScreen', 'reference' => (string) $transaction->tx_ref];
        }
        if ($type === 'mfs') {
            return ['screen' => 'MfsTransactionDetailsScreen', 'reference' => (string) $transaction->tx_ref];
        }
        if ($type === 'microfinance') {
            return ['screen' => 'MicroFinanceTransactionDetailsScreen', 'reference' => (string) $transaction->tx_ref];
        }
        if ($type === 'gift_card') {
            return ['screen' => 'GiftDetailsScreen', 'reference' => (string) $transaction->tx_ref];
        }
        if (str_starts_with($type, 'loan')) {
            $reference = trim((string) ($meta['parent_loan_reference'] ?? $transaction->tx_ref));

            return ['screen' => 'LoanDetailsScreen', 'reference' => $reference !== '' ? $reference : (string) $transaction->tx_ref];
        }
        if (str_starts_with($type, 'savings')) {
            $reference = trim((string) ($meta['savings_reference'] ?? $transaction->tx_ref));

            return ['screen' => 'SavingsDetailsScreen', 'reference' => $reference !== '' ? $reference : (string) $transaction->tx_ref];
        }
        if (str_starts_with($type, 'investment')) {
            $reference = trim((string) ($meta['parent_investment_reference'] ?? $transaction->tx_ref));

            return ['screen' => 'InvestmentDetailsScreen', 'reference' => $reference !== '' ? $reference : (string) $transaction->tx_ref];
        }

        return ['screen' => 'TransactionDetailsScreen', 'reference' => (string) $transaction->tx_ref];
    }

    private function normalizeStatusLabel(string $status): string
    {
        $normalized = trim(str_replace(['_', '-'], ' ', strtolower($status)));
        if ($normalized === '') {
            return 'Completed';
        }

        return ucwords($normalized);
    }

    /**
     * @return array<string, mixed>
     */
    private function formatPreferences(UserAppPreference $preferences, User $user): array
    {
        $statementEmail = trim((string) ($preferences->statement_email ?: $user->email ?: ''));

        return [
            'statement_email' => $statementEmail !== '' ? strtolower($statementEmail) : null,
            'statement_auto_send' => (bool) $preferences->statement_auto_send,
            'statement_last_sent_period' => $preferences->statement_last_sent_period,
        ];
    }
}
