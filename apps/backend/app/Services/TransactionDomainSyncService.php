<?php

namespace App\Services;

use App\Models\AirtimeTopup;
use App\Models\BillPayment;
use App\Models\DonationPayment;
use App\Models\EducationFeePayment;
use App\Models\GiftCardOrder;
use App\Models\Loan;
use App\Models\LoanInstallment;
use App\Models\LoanRepayment;
use App\Models\MfsTransfer;
use App\Models\MicrofinancePayment;
use App\Models\Transaction;
use Illuminate\Support\Facades\Schema;

class TransactionDomainSyncService
{
    /**
     * @var array<string, bool>
     */
    private static array $tableAvailability = [];

    public function __construct(
        private readonly PiiProtectionService $pii,
    ) {}

    public function sync(Transaction $transaction): void
    {
        $type = strtolower(trim((string) $transaction->type));

        match ($type) {
            'loan' => $this->syncLoan($transaction),
            'loan_repayment' => $this->syncLoanRepayment($transaction),
            'mfs' => $this->syncMfsTransfer($transaction),
            'bill_pay' => $this->syncBillPayment($transaction),
            'gift_card' => $this->syncGiftCardOrder($transaction),
            'airtime' => $this->syncAirtimeTopup($transaction),
            'education_fee' => $this->syncEducationFeePayment($transaction),
            'microfinance' => $this->syncMicrofinancePayment($transaction),
            'donation' => $this->syncDonationPayment($transaction),
            default => null,
        };
    }

    private function syncLoan(Transaction $transaction): void
    {
        if (! $this->hasTables('loans')) {
            return;
        }

        $meta = $this->meta($transaction);
        $loan = Loan::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->loanStatus($meta, $transaction->status),
                'offer_id' => $this->string($meta['offer_id'] ?? $meta['product_code'] ?? null),
                'offer_label' => $this->string($meta['offer_label'] ?? $meta['loan_label'] ?? null),
                'score' => (int) ($meta['score'] ?? 0),
                'principal_bdt' => $this->money($meta['principal_bdt'] ?? $meta['amount_bdt'] ?? 0),
                'service_fee_bdt' => $this->money($meta['service_fee_bdt'] ?? $meta['source_fee'] ?? 0),
                'total_repayable_bdt' => $this->money($meta['total_repayable_bdt'] ?? $meta['source_total_debit'] ?? 0),
                'wallet_credit_amount' => $this->money($meta['wallet_credit_amount'] ?? $meta['payout_amount'] ?? $transaction->amount),
                'wallet_credit_currency' => strtoupper((string) ($meta['wallet_credit_currency'] ?? $meta['payout_currency'] ?? $transaction->currency ?? 'USD')),
                'fx_rate_to_bdt' => $this->rate($meta['fx_rate'] ?? 1),
                'monthly_installment_bdt' => $this->money($meta['monthly_installment_bdt'] ?? 0),
                'tenure_months' => (int) ($meta['tenure_months'] ?? 0),
                'annual_rate' => $this->rate($meta['interest_rate'] ?? $meta['annual_rate'] ?? 0, 2),
                'disbursed_at' => $transaction->created_at,
                'next_due_at' => $this->dateTime($meta['next_due_at'] ?? null),
                'maturity_at' => $this->dateTime($meta['maturity_at'] ?? null),
                'paid_at' => $this->dateTime($meta['paid_at'] ?? null),
                'closed_at' => $this->dateTime($meta['closed_at'] ?? null),
                'timeline' => $this->arrayOrNull($meta['timeline'] ?? null),
                'meta' => $meta,
            ],
        );

        $this->syncLoanInstallments($loan, $meta);
    }

    private function syncLoanInstallments(Loan $loan, array $meta): void
    {
        if (! $this->hasTables('loan_installments')) {
            return;
        }

        $schedule = collect((array) ($meta['schedule'] ?? []))
            ->filter(fn ($row): bool => is_array($row))
            ->values();

        if ($schedule->isEmpty()) {
            return;
        }

        $seen = [];
        foreach ($schedule as $index => $row) {
            $installmentNo = (int) ($row['installment_no'] ?? ($index + 1));
            if ($installmentNo <= 0) {
                continue;
            }

            $totalDue = $this->money($row['total_due_bdt'] ?? $row['amount_bdt'] ?? $row['due_amount_bdt'] ?? $row['amount'] ?? 0);
            $paid = $this->money($row['paid_bdt'] ?? $row['paid_amount_bdt'] ?? 0);
            $remaining = $this->money($row['remaining_due_bdt'] ?? max($totalDue - $paid, 0));
            $dueAt = $this->dateTime($row['due_at'] ?? null);
            $dueAtDate = null;
            if ($dueAt !== null) {
                try {
                    $dueAtDate = \Illuminate\Support\Carbon::parse($dueAt)->startOfDay();
                } catch (\Throwable) {
                    $dueAtDate = null;
                }
            }
            $status = $remaining <= 0
                ? 'paid'
                : ($dueAtDate !== null && $dueAtDate->lt(now()->startOfDay())
                    ? 'overdue'
                    : ($dueAtDate !== null && $dueAtDate->equalTo(now()->startOfDay())
                        ? 'due'
                        : 'pending'));

            LoanInstallment::query()->updateOrCreate(
                [
                    'loan_id' => $loan->id,
                    'installment_no' => $installmentNo,
                ],
                [
                    'due_at' => $dueAt,
                    'principal_bdt' => $this->money($row['principal_bdt'] ?? 0),
                    'fee_bdt' => $this->money($row['service_fee_bdt'] ?? $row['fee_bdt'] ?? 0),
                    'total_due_bdt' => $totalDue,
                    'paid_bdt' => $paid,
                    'remaining_due_bdt' => $remaining,
                    'status' => $status,
                    'paid_at' => $this->dateTime($row['paid_at'] ?? null),
                    'meta' => $row,
                ],
            );

            $seen[] = $installmentNo;
        }

        if ($seen !== []) {
            LoanInstallment::query()
                ->where('loan_id', $loan->id)
                ->whereNotIn('installment_no', $seen)
                ->delete();
        }
    }

    private function syncLoanRepayment(Transaction $transaction): void
    {
        if (! $this->hasTables('loan_repayments')) {
            return;
        }

        $meta = $this->meta($transaction);
        $loan = $this->resolveLoan($meta);

        LoanRepayment::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'loan_id' => $loan?->id,
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->status($meta, $transaction->status),
                'mode' => strtolower(trim((string) ($meta['repayment_mode'] ?? $meta['mode'] ?? 'due'))),
                'repayment_bdt' => $this->money($meta['repayment_bdt'] ?? $meta['payout_amount'] ?? 0),
                'source_currency' => strtoupper((string) ($meta['source_currency'] ?? $transaction->currency ?? 'USD')),
                'source_amount' => $this->money($meta['source_amount'] ?? $transaction->amount),
                'fx_rate_to_bdt' => $this->rate($meta['fx_rate'] ?? 1),
                'paid_installments' => $this->arrayOrNull($meta['paid_installments'] ?? $meta['payable_installments'] ?? null),
                'meta' => $meta,
            ],
        );
    }

    private function loanStatus(array $meta, string $fallback): string
    {
        $schedule = collect((array) ($meta['schedule'] ?? []))
            ->filter(fn ($row): bool => is_array($row))
            ->values();

        if ($schedule->isEmpty()) {
            return $this->status($meta, $fallback);
        }

        $remaining = 0.0;
        $hasOverdue = false;
        $today = now()->startOfDay();

        foreach ($schedule as $row) {
            $totalDue = $this->money($row['total_due_bdt'] ?? $row['amount_bdt'] ?? $row['due_amount_bdt'] ?? $row['amount'] ?? 0);
            $paid = $this->money($row['paid_bdt'] ?? $row['paid_amount_bdt'] ?? 0);
            $remainingDue = $this->money($row['remaining_due_bdt'] ?? max($totalDue - $paid, 0));
            $remaining += $remainingDue;

            if ($remainingDue > 0) {
                $dueAt = $this->dateTime($row['due_at'] ?? null);
                if ($dueAt !== null) {
                    try {
                        if (\Illuminate\Support\Carbon::parse($dueAt)->startOfDay()->lt($today)) {
                            $hasOverdue = true;
                        }
                    } catch (\Throwable) {
                    }
                }
            }
        }

        if ($remaining <= 0) {
            return strtolower(trim($fallback)) === 'closed' ? 'closed' : 'paid';
        }

        return $hasOverdue ? 'overdue' : 'active';
    }

    private function syncMfsTransfer(Transaction $transaction): void
    {
        if (! $this->hasTables('mfs_transfers')) {
            return;
        }

        $meta = $this->meta($transaction);

        MfsTransfer::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->status($meta, $transaction->status),
                'provider' => $this->string($meta['provider_name'] ?? $meta['provider'] ?? data_get($meta, 'counterparty.name')),
                'provider_reference' => $this->string($meta['provider_transaction_id'] ?? $meta['operator_transaction_id'] ?? null),
                'recipient_name' => $this->string($meta['recipient_name'] ?? null),
                'recipient_mobile' => $this->string($meta['account_number'] ?? $meta['masked_account_number'] ?? data_get($meta, 'counterparty.mobile')),
                ...$this->pii->phone('recipient_mobile', $meta['account_number'] ?? $meta['masked_account_number'] ?? data_get($meta, 'counterparty.mobile')),
                'purpose' => $this->string($meta['purpose'] ?? null),
                'source_currency' => strtoupper((string) ($meta['source_currency'] ?? $transaction->currency ?? 'USD')),
                'source_amount' => $this->money($meta['source_amount'] ?? $transaction->amount),
                'source_fee' => $this->money($meta['source_fee'] ?? $transaction->fee),
                'source_total_debit' => $this->money($meta['source_total_debit'] ?? abs($transaction->net_amount)),
                'payout_currency' => strtoupper((string) ($meta['payout_currency'] ?? 'BDT')),
                'payout_amount' => $this->money($meta['payout_amount'] ?? $meta['recipient_gets'] ?? 0),
                'fx_rate_to_payout' => $this->rate($meta['fx_rate'] ?? 1),
                'timeline' => $this->arrayOrNull($meta['timeline'] ?? null),
                'meta' => $meta,
            ],
        );
    }

    private function syncBillPayment(Transaction $transaction): void
    {
        if (! $this->hasTables('bill_payments')) {
            return;
        }

        $meta = $this->meta($transaction);

        BillPayment::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->status($meta, $transaction->status),
                'category' => $this->string($meta['category'] ?? null),
                'biller_id' => $this->string($meta['biller_id'] ?? null),
                'biller_name' => $this->string($meta['biller'] ?? data_get($meta, 'counterparty.name')),
                'account_number' => $this->string($meta['account_number'] ?? null),
                ...$this->pii->identifier('account_number', $meta['account_number'] ?? null),
                'customer_name' => $this->string($meta['customer_name'] ?? null),
                'billing_month' => $this->string($meta['billing_month'] ?? null),
                'source_currency' => strtoupper((string) ($meta['source_currency'] ?? $transaction->currency ?? 'USD')),
                'source_amount' => $this->money($meta['source_amount'] ?? $transaction->amount),
                'source_fee' => $this->money($meta['source_fee'] ?? $transaction->fee),
                'source_total_debit' => $this->money($meta['source_total_debit'] ?? abs($transaction->net_amount)),
                'payout_currency' => strtoupper((string) ($meta['payout_currency'] ?? 'BDT')),
                'payout_amount' => $this->money($meta['payout_amount'] ?? $meta['recipient_gets'] ?? 0),
                'fx_rate_to_payout' => $this->rate($meta['fx_rate'] ?? 1),
                'timeline' => $this->arrayOrNull($meta['timeline'] ?? null),
                'meta' => $meta,
            ],
        );
    }

    private function syncGiftCardOrder(Transaction $transaction): void
    {
        if (! $this->hasTables('gift_card_orders')) {
            return;
        }

        $meta = $this->meta($transaction);

        GiftCardOrder::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->status($meta, $transaction->status),
                'provider' => $this->string($meta['gateway'] ?? 'reloadly'),
                'provider_reference' => $this->string($meta['provider_transaction_id'] ?? null),
                'product_id' => $this->string($meta['product_id'] ?? null),
                'product_name' => $this->string($meta['product_name'] ?? null),
                'brand_name' => $this->string($meta['brand_name'] ?? $meta['product_name'] ?? null),
                'category_name' => $this->string($meta['category_name'] ?? null),
                'recipient_name' => $this->string($meta['recipient_name'] ?? null),
                'recipient_email' => $this->string($meta['recipient_email'] ?? null),
                ...$this->pii->email('recipient_email', $meta['recipient_email'] ?? null),
                'quantity' => max(1, (int) ($meta['quantity'] ?? 1)),
                'source_currency' => strtoupper((string) ($meta['source_currency'] ?? $transaction->currency ?? 'USD')),
                'source_amount' => $this->money($meta['source_amount'] ?? $transaction->amount),
                'source_fee' => $this->money($meta['source_fee'] ?? $transaction->fee),
                'source_total_debit' => $this->money($meta['source_total_debit'] ?? abs($transaction->net_amount)),
                'recipient_currency' => strtoupper((string) ($meta['recipient_currency'] ?? $meta['payout_currency'] ?? 'USD')),
                'recipient_total' => $this->money($meta['recipient_total'] ?? $meta['recipient_gets'] ?? 0),
                'timeline' => $this->arrayOrNull($meta['timeline'] ?? null),
                'meta' => $meta,
            ],
        );
    }

    private function syncAirtimeTopup(Transaction $transaction): void
    {
        if (! $this->hasTables('airtime_topups')) {
            return;
        }

        $meta = $this->meta($transaction);

        AirtimeTopup::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->status($meta, $transaction->status),
                'provider' => $this->string($meta['gateway'] ?? 'reloadly'),
                'provider_reference' => $this->string($meta['provider_transaction_id'] ?? null),
                'country_code' => strtoupper((string) ($meta['country_code'] ?? '')),
                'operator_id' => $this->string($meta['operator_id'] ?? null),
                'operator_name' => $this->string($meta['operator_name'] ?? null),
                'recipient_mobile' => $this->string($meta['phone_number'] ?? data_get($meta, 'counterparty.mobile')),
                ...$this->pii->phone('recipient_mobile', $meta['phone_number'] ?? data_get($meta, 'counterparty.mobile')),
                'recipient_name' => $this->string($meta['recipient_name'] ?? data_get($meta, 'counterparty.name')),
                'source_currency' => strtoupper((string) ($meta['wallet_currency'] ?? $meta['source_currency'] ?? $transaction->currency ?? 'USD')),
                'source_amount' => $this->money($meta['wallet_amount'] ?? $meta['source_amount'] ?? $transaction->amount),
                'source_fee' => $this->money($meta['source_fee'] ?? $transaction->fee),
                'source_total_debit' => $this->money($meta['source_total_debit'] ?? abs($transaction->net_amount)),
                'delivered_currency' => strtoupper((string) ($meta['delivered_currency'] ?? $meta['requested_currency'] ?? '')),
                'delivered_amount' => $this->money($meta['delivered_amount'] ?? $meta['requested_amount'] ?? 0),
                'timeline' => $this->arrayOrNull($meta['timeline'] ?? null),
                'meta' => $meta,
            ],
        );
    }

    private function syncEducationFeePayment(Transaction $transaction): void
    {
        if (! $this->hasTables('education_fee_payments')) {
            return;
        }

        $meta = $this->meta($transaction);

        EducationFeePayment::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->status($meta, $transaction->status),
                'institution_id' => $this->string($meta['institution_id'] ?? null),
                'institution_name' => $this->string($meta['institution'] ?? data_get($meta, 'counterparty.name')),
                'student_name' => $this->string($meta['student_name'] ?? null),
                'student_identifier' => $this->string($meta['student_id'] ?? null),
                ...$this->pii->identifier('student_identifier', $meta['student_id'] ?? null),
                'fee_type' => $this->string($meta['fee_type'] ?? null),
                'source_currency' => strtoupper((string) ($meta['source_currency'] ?? $transaction->currency ?? 'USD')),
                'source_amount' => $this->money($meta['source_amount'] ?? $transaction->amount),
                'source_fee' => $this->money($meta['source_fee'] ?? $transaction->fee),
                'source_total_debit' => $this->money($meta['source_total_debit'] ?? abs($transaction->net_amount)),
                'payout_currency' => strtoupper((string) ($meta['payout_currency'] ?? 'BDT')),
                'payout_amount' => $this->money($meta['payout_amount'] ?? $meta['recipient_gets'] ?? 0),
                'fx_rate_to_payout' => $this->rate($meta['fx_rate'] ?? 1),
                'timeline' => $this->arrayOrNull($meta['timeline'] ?? null),
                'meta' => $meta,
            ],
        );
    }

    private function syncMicrofinancePayment(Transaction $transaction): void
    {
        if (! $this->hasTables('microfinance_payments')) {
            return;
        }

        $meta = $this->meta($transaction);

        MicrofinancePayment::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->status($meta, $transaction->status),
                'institution_id' => $this->string($meta['provider_id'] ?? null),
                'institution_name' => $this->string($meta['provider_name'] ?? data_get($meta, 'counterparty.name')),
                'member_name' => $this->string($meta['member_name'] ?? null),
                'member_identifier' => $this->string($meta['member_id'] ?? null),
                'registered_mobile' => $this->string($meta['mobile_number'] ?? null),
                ...$this->pii->identifier('member_identifier', $meta['member_id'] ?? null),
                ...$this->pii->phone('registered_mobile', $meta['mobile_number'] ?? null),
                'branch_name' => $this->string($meta['branch_name'] ?? null),
                'source_currency' => strtoupper((string) ($meta['source_currency'] ?? $transaction->currency ?? 'USD')),
                'source_amount' => $this->money($meta['source_amount'] ?? $transaction->amount),
                'source_fee' => $this->money($meta['source_fee'] ?? $transaction->fee),
                'source_total_debit' => $this->money($meta['source_total_debit'] ?? abs($transaction->net_amount)),
                'payout_currency' => strtoupper((string) ($meta['payout_currency'] ?? 'BDT')),
                'payout_amount' => $this->money($meta['payout_amount'] ?? $meta['recipient_gets'] ?? 0),
                'fx_rate_to_payout' => $this->rate($meta['fx_rate'] ?? 1),
                'timeline' => $this->arrayOrNull($meta['timeline'] ?? null),
                'meta' => $meta,
            ],
        );
    }

    private function syncDonationPayment(Transaction $transaction): void
    {
        if (! $this->hasTables('donation_payments')) {
            return;
        }

        $meta = $this->meta($transaction);

        DonationPayment::query()->updateOrCreate(
            ['transaction_id' => $transaction->id],
            [
                'user_id' => $transaction->user_id,
                'wallet_id' => $transaction->wallet_id,
                'reference' => $transaction->tx_ref,
                'status' => $this->status($meta, $transaction->status),
                'campaign_id' => $this->string($meta['campaign_id'] ?? null),
                'campaign_name' => $this->string($meta['campaign_name'] ?? data_get($meta, 'counterparty.name')),
                'cause' => $this->string($meta['cause'] ?? null),
                'donor_name' => $this->string($meta['donor_name'] ?? null),
                'donor_email' => $this->string($meta['donor_email'] ?? null),
                ...$this->pii->email('donor_email', $meta['donor_email'] ?? null),
                'source_currency' => strtoupper((string) ($meta['source_currency'] ?? $transaction->currency ?? 'USD')),
                'source_amount' => $this->money($meta['source_amount'] ?? $transaction->amount),
                'source_fee' => $this->money($meta['source_fee'] ?? $transaction->fee),
                'source_total_debit' => $this->money($meta['source_total_debit'] ?? abs($transaction->net_amount)),
                'campaign_currency' => strtoupper((string) ($meta['campaign_currency'] ?? $meta['payout_currency'] ?? 'USD')),
                'campaign_amount' => $this->money($meta['campaign_received_amount'] ?? $meta['payout_amount'] ?? 0),
                'fx_rate_to_campaign' => $this->rate($meta['fx_rate'] ?? 1),
                'timeline' => $this->arrayOrNull($meta['timeline'] ?? null),
                'meta' => $meta,
            ],
        );
    }

    private function resolveLoan(array $meta): ?Loan
    {
        if (! $this->hasTables('loans')) {
            return null;
        }

        $parentLoanTransactionId = (int) ($meta['parent_loan_id'] ?? 0);
        if ($parentLoanTransactionId > 0) {
            $loan = Loan::query()->where('transaction_id', $parentLoanTransactionId)->first();
            if ($loan instanceof Loan) {
                return $loan;
            }
        }

        $reference = $this->string($meta['parent_loan_reference'] ?? null);
        if ($reference !== null) {
            return Loan::query()->where('reference', $reference)->first();
        }

        return null;
    }

    private function meta(Transaction $transaction): array
    {
        return is_array($transaction->meta) ? $transaction->meta : [];
    }

    private function hasTables(string ...$tables): bool
    {
        foreach ($tables as $table) {
            if (! array_key_exists($table, self::$tableAvailability)) {
                self::$tableAvailability[$table] = Schema::hasTable($table);
            }

            if (! self::$tableAvailability[$table]) {
                return false;
            }
        }

        return true;
    }

    private function status(array $meta, ?string $fallback = null): string
    {
        return strtolower(trim((string) ($meta['loan_status'] ?? $meta['status'] ?? $fallback ?? 'pending')));
    }

    private function money(mixed $value): float
    {
        return round((float) $value, 2);
    }

    private function rate(mixed $value, int $precision = 8): float
    {
        return round((float) $value, $precision);
    }

    private function string(mixed $value): ?string
    {
        $text = trim((string) $value);

        return $text === '' ? null : $text;
    }

    /**
     * @return array<int|string, mixed>|null
     */
    private function arrayOrNull(mixed $value): ?array
    {
        return is_array($value) ? $value : null;
    }

    private function dateTime(mixed $value): mixed
    {
        if ($value === null || $value === '') {
            return null;
        }

        return $value;
    }
}
