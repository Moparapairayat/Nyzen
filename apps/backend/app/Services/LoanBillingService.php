<?php

namespace App\Services;

use App\Models\Loan;
use App\Models\LoanInstallment;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class LoanBillingService
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
        private readonly TransactionDomainSyncService $domainSync,
    ) {}

    /**
     * @return array{processed:int,charged:int,overdue:int,paid:int,closed:int,skipped:int}
     */
    public function processDueLoans(?Carbon $targetDate = null, int $limit = 250): array
    {
        $date = ($targetDate ?: now())->copy()->startOfDay();
        $loans = Loan::query()
            ->with(['transaction.user', 'installments'])
            ->whereIn('status', ['active', 'overdue', 'paid'])
            ->whereNull('closed_at')
            ->orderBy('next_due_at')
            ->limit(max($limit, 1))
            ->get();

        return $this->processLoans($loans, $date, true);
    }

    /**
     * @return array{processed:int,charged:int,overdue:int,paid:int,closed:int,skipped:int}
     */
    public function processDueLoansForUser(User $user, ?Carbon $targetDate = null): array
    {
        $date = ($targetDate ?: now())->copy()->startOfDay();
        $loans = Loan::query()
            ->with(['transaction.user', 'installments'])
            ->where('user_id', $user->id)
            ->whereIn('status', ['active', 'overdue', 'paid'])
            ->whereNull('closed_at')
            ->orderBy('next_due_at')
            ->get();

        return $this->processLoans($loans, $date, true);
    }

    /**
     * @return array<string, mixed>
     */
    public function preview(Transaction|Loan $loan, ?string $displayCurrency = null, string $mode = 'due'): array
    {
        $domainLoan = $this->resolveDomainLoanRecord($loan);
        $snapshot = $this->loanSnapshot($domainLoan, now()->startOfDay());
        $mode = strtolower(trim($mode)) === 'full' ? 'full' : 'due';

        $payableRows = $mode === 'full'
            ? $snapshot['unpaid_installments']
            : $snapshot['due_installments'];

        if ($mode === 'due' && $payableRows === [] && $snapshot['next_installment'] !== null) {
            $payableRows = [$snapshot['next_installment']];
        }

        if ($payableRows === []) {
            throw ValidationException::withMessages([
                'loan_reference' => ['This loan has no payable installments right now.'],
            ]);
        }

        $amountBdt = round(collect($payableRows)->sum(fn (array $row): float => (float) ($row['remaining_due_bdt'] ?? 0)), 2);
        $sourceCurrency = strtoupper((string) ($displayCurrency
            ?: $domainLoan->wallet_credit_currency
            ?: data_get($domainLoan->meta, 'wallet_credit_currency')
            ?: optional($domainLoan->wallet)->currency
            ?: 'USD'));
        $sourceAmount = round($this->walletFlow->convertAmount($amountBdt, 'BDT', $sourceCurrency), 2);
        $fxRate = round($this->walletFlow->convertAmount(1, $sourceCurrency, 'BDT'), 8);
        $payableInstallments = array_values(array_map(
            static fn (array $row): int => (int) ($row['installment_no'] ?? 0),
            $payableRows,
        ));

        $remainingRows = collect($snapshot['unpaid_installments'])
            ->reject(fn (array $row): bool => in_array((int) ($row['installment_no'] ?? 0), $payableInstallments, true))
            ->values();
        $nextRemaining = $remainingRows->first();

        return [
            'mode' => $mode,
            'amount_bdt' => $amountBdt,
            'amount_currency' => 'BDT',
            'source_amount' => $sourceAmount,
            'source_currency' => $sourceCurrency,
            'source_total_debit' => $sourceAmount,
            'source_fee' => 0.0,
            'fx_rate' => $fxRate,
            'fx_label' => sprintf('1 %s = %.4f BDT', $sourceCurrency, $fxRate),
            'remaining_balance_bdt_before' => $snapshot['remaining_balance_bdt'],
            'remaining_balance_bdt_after' => round(max(0, $snapshot['remaining_balance_bdt'] - $amountBdt), 2),
            'next_due_at' => $nextRemaining['due_at'] ?? null,
            'next_due_amount_bdt' => round((float) ($nextRemaining['remaining_due_bdt'] ?? 0), 2),
            'payable_installments' => $payableInstallments,
            'loan_status_before' => $snapshot['loan_status'],
        ];
    }

    /**
     * @return array{status:string,message:string,loan:?Transaction,repayment:?Transaction,preview:array<string,mixed>}
     */
    public function repayNow(
        User $user,
        Transaction|Loan $loan,
        string $mode = 'due',
        ?string $displayCurrency = null,
    ): array {
        $domainLoan = $this->resolveDomainLoanRecord($loan);
        if ((int) $domainLoan->user_id !== (int) $user->id) {
            throw ValidationException::withMessages([
                'loan_reference' => ['This loan does not belong to the authenticated user.'],
            ]);
        }

        $preview = $this->preview($domainLoan, $displayCurrency, $mode);
        $wallet = $this->walletFlow->walletFor($user, (string) $preview['source_currency']);
        $available = round($this->walletFlow->displayBalance($wallet, (string) $preview['source_currency']), 2);
        if ($available + 0.0001 < (float) $preview['source_total_debit']) {
            throw ValidationException::withMessages([
                'amount' => [sprintf(
                    'Insufficient balance. You need %.2f %s to pay this loan installment. Your available balance is %.2f %s.',
                    (float) $preview['source_total_debit'],
                    (string) $preview['source_currency'],
                    $available,
                    (string) $preview['source_currency'],
                )],
            ]);
        }

        $result = DB::transaction(function () use ($user, $domainLoan, $preview, $wallet): array {
            /** @var Loan $lockedLoan */
            $lockedLoan = Loan::query()
                ->with(['transaction.user', 'installments'])
                ->whereKey($domainLoan->id)
                ->lockForUpdate()
                ->firstOrFail();
            $lockedPreview = $this->preview($lockedLoan, (string) $preview['source_currency'], (string) $preview['mode']);

            $loanTransaction = $lockedLoan->transaction;
            if (! $loanTransaction instanceof Transaction) {
                throw ValidationException::withMessages([
                    'loan_reference' => ['This loan is missing its ledger reference.'],
                ]);
            }

            $repayment = $this->walletFlow->record(
                $user,
                $wallet,
                'loan_repayment',
                'debit',
                (float) $lockedPreview['source_amount'],
                0,
                -(float) $lockedPreview['source_total_debit'],
                'NyZen loan repayment',
                [
                    'parent_loan_id' => $loanTransaction->id,
                    'parent_loan_reference' => $loanTransaction->tx_ref,
                    'repayment_mode' => $lockedPreview['mode'],
                    'repayment_bdt' => (float) $lockedPreview['amount_bdt'],
                    'repayment_bdt_currency' => 'BDT',
                    'source_currency' => (string) $lockedPreview['source_currency'],
                    'source_amount' => (float) $lockedPreview['source_amount'],
                    'source_total_debit' => (float) $lockedPreview['source_total_debit'],
                    'source_fee' => 0.0,
                    'fx_rate' => (float) $lockedPreview['fx_rate'],
                    'fx_label' => (string) $lockedPreview['fx_label'],
                    'paid_installments' => $lockedPreview['payable_installments'],
                    'counterparty' => [
                        'type' => 'SYSTEM',
                        'name' => 'NyZen Loan',
                    ],
                ],
                'success',
            );

            $applied = $this->applyRepaymentToLoan(
                $lockedLoan,
                (float) $lockedPreview['amount_bdt'],
                (array) $lockedPreview['payable_installments'],
                (string) $repayment->tx_ref,
                now()->toIso8601String(),
            );

            return [
                'loan' => $applied['loan'],
                'repayment' => $repayment->fresh(),
                'preview' => $lockedPreview,
            ];
        });

        $message = (string) ($result['preview']['mode'] ?? 'due') === 'full'
            ? 'Your loan was settled successfully.'
            : 'Your loan repayment was recorded successfully.';

        return [
            'status' => 'success',
            'message' => $message,
            'loan' => $result['loan'] instanceof Transaction ? $result['loan'] : null,
            'repayment' => $result['repayment'] instanceof Transaction ? $result['repayment'] : null,
            'preview' => is_array($result['preview'] ?? null) ? $result['preview'] : [],
        ];
    }

    /**
     * @param  EloquentCollection<int, Loan>  $loans
     * @return array{processed:int,charged:int,overdue:int,paid:int,closed:int,skipped:int}
     */
    private function processLoans(EloquentCollection $loans, Carbon $date, bool $attemptCollection): array
    {
        $stats = [
            'processed' => 0,
            'charged' => 0,
            'overdue' => 0,
            'paid' => 0,
            'closed' => 0,
            'skipped' => 0,
        ];

        foreach ($loans as $loan) {
            $stats['processed']++;
            $result = $this->processSingleLoan($loan, $date, $attemptCollection);
            if (! isset($stats[$result])) {
                $result = 'skipped';
            }
            $stats[$result]++;
        }

        return $stats;
    }

    private function processSingleLoan(Loan $loan, Carbon $date, bool $attemptCollection): string
    {
        $loan->loadMissing(['transaction.user', 'installments']);
        if (! $this->isLoanReadyForProcessing($loan, $date)) {
            return 'skipped';
        }

        $snapshot = $this->loanSnapshot($loan, $date);
        if ($snapshot['remaining_balance_bdt'] <= 0) {
            $status = strtolower((string) $loan->status);
            if ($status === 'paid' && $loan->paid_at instanceof Carbon && $loan->paid_at->copy()->startOfDay()->lt($date)) {
                $this->closeLoan($loan);

                return 'closed';
            }

            $this->persistLoanState($loan, [
                'status' => 'paid',
                'paid_at' => $loan->paid_at ?: now(),
                'next_due_at' => null,
                'meta' => [
                    'schedule' => $snapshot['schedule'],
                    'remaining_balance_bdt' => 0.0,
                    'remaining_balance_currency' => 'BDT',
                    'next_due_amount_bdt' => 0.0,
                    'overdue_amount_bdt' => 0.0,
                    'repaid_installments' => $snapshot['repaid_installments'],
                    'remaining_installments' => 0,
                ],
            ]);

            return 'paid';
        }

        if ($snapshot['due_amount_bdt'] <= 0) {
            return 'skipped';
        }

        if (! $attemptCollection) {
            return $this->markOverdue($loan, $snapshot, $date);
        }

        $loanTransaction = $loan->transaction;
        $user = $loanTransaction?->user;
        if (! $loanTransaction instanceof Transaction || ! $user instanceof User) {
            return 'skipped';
        }

        $sourceCurrency = strtoupper((string) ($loan->wallet_credit_currency ?: data_get($loan->meta, 'wallet_credit_currency') ?: $loan->wallet?->currency ?: 'USD'));
        $preview = $this->preview($loan, $sourceCurrency, 'due');
        $wallet = $this->walletFlow->walletFor($user, (string) $preview['source_currency']);
        $available = round($this->walletFlow->displayBalance($wallet, (string) $preview['source_currency']), 2);
        if ($available + 0.0001 < (float) $preview['source_total_debit']) {
            return $this->markOverdue($loan, $snapshot, $date);
        }

        $repayment = $this->walletFlow->record(
            $user,
            $wallet,
            'loan_repayment',
            'debit',
            (float) $preview['source_amount'],
            0,
            -(float) $preview['source_total_debit'],
            'Auto-collected NyZen loan installment',
            [
                'parent_loan_id' => $loanTransaction->id,
                'parent_loan_reference' => $loanTransaction->tx_ref,
                'repayment_mode' => 'due',
                'repayment_bdt' => (float) $preview['amount_bdt'],
                'repayment_bdt_currency' => 'BDT',
                'source_currency' => (string) $preview['source_currency'],
                'source_amount' => (float) $preview['source_amount'],
                'source_total_debit' => (float) $preview['source_total_debit'],
                'source_fee' => 0.0,
                'fx_rate' => (float) $preview['fx_rate'],
                'fx_label' => (string) $preview['fx_label'],
                'paid_installments' => $preview['payable_installments'],
                'auto_collected' => true,
                'counterparty' => [
                    'type' => 'SYSTEM',
                    'name' => 'NyZen Loan',
                ],
            ],
            'success',
        );

        $applied = $this->applyRepaymentToLoan(
            $loan->fresh(['transaction.user', 'installments']),
            (float) $preview['amount_bdt'],
            (array) $preview['payable_installments'],
            (string) $repayment->tx_ref,
            now()->toIso8601String(),
        );

        return (string) ($applied['result'] ?? 'charged');
    }

    /**
     * @param  array<string, mixed>  $snapshot
     */
    private function markOverdue(Loan $loan, array $snapshot, Carbon $date): string
    {
        $wasOverdue = strtolower((string) $loan->status) === 'overdue';
        $updated = $this->persistLoanState($loan, [
            'status' => 'overdue',
            'next_due_at' => $snapshot['next_due_at'] ? Carbon::parse((string) $snapshot['next_due_at']) : null,
            'meta' => [
                'schedule' => $snapshot['schedule'],
                'remaining_balance_bdt' => $snapshot['remaining_balance_bdt'],
                'remaining_balance_currency' => 'BDT',
                'next_due_amount_bdt' => $snapshot['next_due_amount_bdt'],
                'overdue_amount_bdt' => max($snapshot['overdue_amount_bdt'], $snapshot['due_amount_bdt']),
                'repaid_installments' => $snapshot['repaid_installments'],
                'remaining_installments' => $snapshot['remaining_installments'],
                'status_changed_at' => $date->toIso8601String(),
            ],
        ]);

        if (! $wasOverdue && $updated->user instanceof User) {
            $this->notifications->notify(
                $updated->user,
                'Loan repayment overdue',
                sprintf(
                    'A loan installment of %.2f BDT is overdue. Add funds to your wallet to restore your repayment schedule.',
                    max((float) $snapshot['due_amount_bdt'], (float) $snapshot['overdue_amount_bdt']),
                ),
                [
                    'reference' => $updated->tx_ref,
                    'amount' => max((float) $snapshot['due_amount_bdt'], (float) $snapshot['overdue_amount_bdt']),
                    'currency' => 'BDT',
                ],
                [
                    'category' => 'loan',
                    'type' => 'loan_overdue',
                ],
            );
        }

        return 'overdue';
    }

    private function closeLoan(Loan $loan): Loan
    {
        $transaction = $this->persistLoanState($loan, [
            'status' => 'closed',
            'closed_at' => now(),
            'meta' => [
                'closed_at' => now()->toIso8601String(),
                'remaining_balance_bdt' => 0.0,
                'remaining_balance_currency' => 'BDT',
                'next_due_amount_bdt' => 0.0,
                'overdue_amount_bdt' => 0.0,
            ],
        ]);

        if ($transaction->user instanceof User) {
            $this->notifications->notify(
                $transaction->user,
                'Loan closed',
                'Your loan has been fully settled and closed successfully.',
                [
                    'reference' => $transaction->tx_ref,
                    'amount' => 0,
                    'currency' => 'BDT',
                ],
                [
                    'category' => 'loan',
                    'type' => 'loan_closed',
                ],
            );
        }

        return $loan->fresh();
    }

    /**
     * @param  list<int>  $installmentNumbers
     * @return array{loan:Transaction,result:string,snapshot:array<string,mixed>}
     */
    private function applyRepaymentToLoan(
        Loan $loan,
        float $paymentBdt,
        array $installmentNumbers,
        string $repaymentReference,
        string $paidAt,
    ): array {
        $remainingPayment = round($paymentBdt, 2);
        $paidAtCarbon = Carbon::parse($paidAt);

        $installments = $loan->installments()
            ->whereIn('installment_no', $installmentNumbers)
            ->orderBy('installment_no')
            ->get();

        foreach ($installments as $installment) {
            if ($remainingPayment <= 0) {
                break;
            }

            $remainingDue = round((float) $installment->remaining_due_bdt, 2);
            if ($remainingDue <= 0) {
                continue;
            }

            $applied = round(min($remainingPayment, $remainingDue), 2);
            $newPaid = round((float) $installment->paid_bdt + $applied, 2);
            $newRemaining = round(max(0, $remainingDue - $applied), 2);
            $installmentMeta = is_array($installment->meta) ? $installment->meta : [];
            $installmentMeta['last_repayment_reference'] = $repaymentReference;
            $installmentMeta['last_repayment_at'] = $paidAtCarbon->toIso8601String();

            $installment->update([
                'paid_bdt' => $newPaid,
                'remaining_due_bdt' => $newRemaining,
                'status' => $newRemaining <= 0 ? 'paid' : strtolower((string) $installment->status),
                'paid_at' => $newRemaining <= 0 ? $paidAtCarbon : $installment->paid_at,
                'meta' => $installmentMeta,
            ]);

            $remainingPayment = round(max(0, $remainingPayment - $applied), 2);
        }

        $loan = $loan->fresh(['transaction.user', 'installments']);
        $snapshot = $this->loanSnapshot($loan, $paidAtCarbon->copy()->startOfDay());
        $status = $snapshot['remaining_balance_bdt'] <= 0
            ? 'paid'
            : ($snapshot['overdue_amount_bdt'] > 0 ? 'overdue' : 'active');
        $loanTransaction = $this->persistLoanState($loan, [
            'status' => $status,
            'next_due_at' => $snapshot['next_due_at'] ? Carbon::parse((string) $snapshot['next_due_at']) : null,
            'paid_at' => $status === 'paid' ? $paidAtCarbon : null,
            'meta' => [
                'schedule' => $snapshot['schedule'],
                'remaining_balance_bdt' => $snapshot['remaining_balance_bdt'],
                'remaining_balance_currency' => 'BDT',
                'next_due_amount_bdt' => $snapshot['next_due_amount_bdt'],
                'overdue_amount_bdt' => $snapshot['overdue_amount_bdt'],
                'repaid_installments' => $snapshot['repaid_installments'],
                'remaining_installments' => $snapshot['remaining_installments'],
                'next_due_at' => $snapshot['next_due_at'],
                'last_repayment_reference' => $repaymentReference,
                'last_repayment_at' => $paidAtCarbon->toIso8601String(),
            ],
        ]);

        $result = $status === 'paid' ? 'paid' : 'charged';

        return [
            'loan' => $loanTransaction,
            'result' => $result,
            'snapshot' => $snapshot,
        ];
    }

    /**
     * @param  array{status:string,next_due_at?:Carbon|null,paid_at?:Carbon|null,closed_at?:Carbon|null,meta?:array<string,mixed>}  $update
     */
    private function persistLoanState(Loan $loan, array $update): Transaction
    {
        $loan->loadMissing(['transaction.user', 'installments']);
        $currentMeta = is_array($loan->meta) ? $loan->meta : [];
        $meta = array_replace_recursive($currentMeta, $update['meta'] ?? []);
        $status = strtolower((string) ($update['status'] ?? $loan->status ?: 'active'));
        $changedAt = now()->toIso8601String();
        $timeline = $this->loanTimelineForStatus($meta, $status, $changedAt);
        $meta['loan_status'] = $status;
        $meta['timeline'] = $timeline;
        $meta['disbursement_timeline'] = $timeline;
        $meta['status_changed_at'] = $changedAt;

        $loan->update([
            'status' => $status,
            'next_due_at' => $update['next_due_at'] ?? $loan->next_due_at,
            'paid_at' => $update['paid_at'] ?? $loan->paid_at,
            'closed_at' => $update['closed_at'] ?? $loan->closed_at,
            'timeline' => $timeline,
            'meta' => $meta,
        ]);

        return $this->syncLoanTransactionMirror($loan->fresh(['transaction.user', 'installments']), $meta, $status);
    }

    /**
     * @return array<string, mixed>
     */
    private function loanSnapshot(Loan $loan, Carbon $date): array
    {
        $scheduleRows = $loan->relationLoaded('installments')
            ? $loan->installments->all()
            : $loan->installments()->orderBy('installment_no')->get()->all();

        if ($scheduleRows === []) {
            $metaSchedule = collect((array) data_get($loan->meta, 'schedule', []))
                ->filter(fn ($row): bool => is_array($row))
                ->values()
                ->all();

            return $this->loanSnapshotFromSchedule(is_array($loan->meta) ? $loan->meta : [], $metaSchedule, $date);
        }

        $schedule = collect($scheduleRows)
            ->map(function (LoanInstallment $installment) use ($date): array {
                $remainingDue = round((float) ($installment->remaining_due_bdt ?? max(((float) $installment->total_due_bdt - (float) $installment->paid_bdt), 0)), 2);
                $dueAt = $installment->due_at?->copy();
                $status = $remainingDue <= 0
                    ? 'paid'
                    : ($dueAt instanceof Carbon && $dueAt->copy()->startOfDay()->lt($date) ? 'overdue'
                        : ($dueAt instanceof Carbon && $dueAt->copy()->startOfDay()->equalTo($date) ? 'due' : 'upcoming'));

                return [
                    'installment_no' => (int) $installment->installment_no,
                    'due_at' => $dueAt?->toIso8601String(),
                    'principal_bdt' => round((float) $installment->principal_bdt, 2),
                    'service_fee_bdt' => round((float) $installment->fee_bdt, 2),
                    'fee_bdt' => round((float) $installment->fee_bdt, 2),
                    'total_due_bdt' => round((float) $installment->total_due_bdt, 2),
                    'paid_amount_bdt' => round((float) $installment->paid_bdt, 2),
                    'paid_bdt' => round((float) $installment->paid_bdt, 2),
                    'remaining_due_bdt' => $remainingDue,
                    'status' => $status,
                    'paid_at' => $installment->paid_at?->toIso8601String(),
                ];
            })
            ->values();

        return $this->loanSnapshotFromSchedule(is_array($loan->meta) ? $loan->meta : [], $schedule->all(), $date);
    }

    /**
     * @param  array<string, mixed>  $meta
     * @param  list<array<string, mixed>>  $scheduleRows
     * @return array<string, mixed>
     */
    private function loanSnapshotFromSchedule(array $meta, array $scheduleRows, Carbon $date): array
    {
        $schedule = collect($scheduleRows)
            ->map(function (array $row) use ($date): array {
                $item = $row;
                $remainingDue = round((float) ($item['remaining_due_bdt'] ?? max(((float) ($item['total_due_bdt'] ?? 0) - (float) ($item['paid_amount_bdt'] ?? $item['paid_bdt'] ?? 0)), 0)), 2);
                $paidAmount = round((float) ($item['paid_amount_bdt'] ?? $item['paid_bdt'] ?? 0), 2);
                $dueAt = $this->normalizeDateTimeString($item['due_at'] ?? null);

                if ($remainingDue <= 0) {
                    $status = 'paid';
                } elseif ($dueAt !== null) {
                    $dueDate = Carbon::parse($dueAt)->startOfDay();
                    $status = $dueDate->lt($date) ? 'overdue' : ($dueDate->equalTo($date) ? 'due' : 'upcoming');
                } else {
                    $status = 'upcoming';
                }

                $item['due_at'] = $dueAt;
                $item['paid_amount_bdt'] = $paidAmount;
                $item['paid_bdt'] = $paidAmount;
                $item['remaining_due_bdt'] = $remainingDue;
                $item['status'] = $status;

                return $item;
            })
            ->sortBy('installment_no')
            ->values();

        $unpaid = $schedule->filter(fn (array $row): bool => (float) ($row['remaining_due_bdt'] ?? 0) > 0)->values();
        $dueRows = $unpaid
            ->filter(fn (array $row): bool => in_array((string) ($row['status'] ?? ''), ['due', 'overdue'], true))
            ->values();
        $nextInstallment = $unpaid->first();

        return [
            'schedule' => $schedule->all(),
            'unpaid_installments' => $unpaid->all(),
            'due_installments' => $dueRows->all(),
            'next_installment' => is_array($nextInstallment) ? $nextInstallment : null,
            'remaining_balance_bdt' => round($unpaid->sum(fn (array $row): float => (float) ($row['remaining_due_bdt'] ?? 0)), 2),
            'due_amount_bdt' => round($dueRows->sum(fn (array $row): float => (float) ($row['remaining_due_bdt'] ?? 0)), 2),
            'overdue_amount_bdt' => round($schedule
                ->filter(fn (array $row): bool => (string) ($row['status'] ?? '') === 'overdue')
                ->sum(fn (array $row): float => (float) ($row['remaining_due_bdt'] ?? 0)), 2),
            'next_due_at' => is_array($nextInstallment) ? ($nextInstallment['due_at'] ?? null) : null,
            'next_due_amount_bdt' => round((float) (is_array($nextInstallment) ? ($nextInstallment['remaining_due_bdt'] ?? 0) : 0), 2),
            'repaid_installments' => $schedule->filter(fn (array $row): bool => (string) ($row['status'] ?? '') === 'paid')->count(),
            'remaining_installments' => $unpaid->count(),
            'loan_status' => strtolower((string) ($meta['loan_status'] ?? $meta['status'] ?? 'active')),
        ];
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return list<array<string, mixed>>
     */
    private function loanTimelineForStatus(array $meta, string $status, string $changedAt): array
    {
        $timeline = collect((array) ($meta['timeline'] ?? $meta['disbursement_timeline'] ?? []))
            ->filter(fn ($row): bool => is_array($row))
            ->values();

        $label = match ($status) {
            'active' => 'Repayment Active',
            'overdue' => 'Repayment Overdue',
            'paid' => 'Loan Paid',
            'closed' => 'Loan Closed',
            default => 'Loan Update',
        };

        $index = $timeline->search(fn (array $row): bool => strtolower((string) ($row['status'] ?? '')) === $status);
        $entry = [
            'status' => $status,
            'label' => $label,
            'completed' => true,
            'date' => $changedAt,
        ];

        if ($index === false) {
            $timeline->push($entry);
        } else {
            $timeline->put((int) $index, array_merge($timeline->get((int) $index), $entry));
        }

        return $timeline->values()->all();
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function syncLoanTransactionMirror(Loan $loan, array $meta, string $status): Transaction
    {
        $transaction = $loan->transaction;
        if (! $transaction instanceof Transaction) {
            throw ValidationException::withMessages([
                'loan_reference' => ['This loan is missing its ledger reference.'],
            ]);
        }

        $transaction->update([
            'status' => $status,
            'meta' => $meta,
        ]);

        return $transaction->fresh();
    }

    private function resolveDomainLoanRecord(Transaction|Loan $loan): Loan
    {
        if ($loan instanceof Loan) {
            $loan->loadMissing(['transaction.user', 'wallet', 'installments', 'repayments.transaction']);

            return $loan;
        }

        $domainLoan = Loan::query()
            ->with(['transaction.user', 'wallet', 'installments', 'repayments.transaction'])
            ->where('transaction_id', $loan->id)
            ->first();

        if (! $domainLoan instanceof Loan) {
            $this->domainSync->sync($loan);
            $domainLoan = Loan::query()
                ->with(['transaction.user', 'wallet', 'installments', 'repayments.transaction'])
                ->where('transaction_id', $loan->id)
                ->first();
        }

        if (! $domainLoan instanceof Loan) {
            throw ValidationException::withMessages([
                'loan_reference' => ['This loan record is unavailable.'],
            ]);
        }

        return $domainLoan;
    }

    private function normalizeDateTimeString(mixed $value): ?string
    {
        $raw = is_scalar($value) ? trim((string) $value) : '';
        if ($raw === '') {
            return null;
        }

        try {
            return Carbon::parse($raw)->toIso8601String();
        } catch (\Throwable) {
            return null;
        }
    }

    private function isLoanReadyForProcessing(Loan $loan, Carbon $date): bool
    {
        $status = strtolower((string) $loan->status);
        if (in_array($status, ['closed', 'cancelled'], true)) {
            return false;
        }

        if ($loan->closed_at !== null) {
            return false;
        }

        if ($loan->disbursed_at instanceof Carbon && $loan->disbursed_at->copy()->startOfDay()->gt($date)) {
            return false;
        }

        return true;
    }
}
