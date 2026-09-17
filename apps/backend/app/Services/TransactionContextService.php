<?php

namespace App\Services;

use App\Models\AirtimeTopup;
use App\Models\BillPayment;
use App\Models\DonationPayment;
use App\Models\EducationFeePayment;
use App\Models\GiftCardOrder;
use App\Models\Loan;
use App\Models\LoanRepayment;
use App\Models\MfsTransfer;
use App\Models\MicrofinancePayment;
use App\Models\Transaction;

class TransactionContextService
{
    /**
     * @param  iterable<int, Transaction>  $transactions
     * @return array<int, array<string, mixed>>
     */
    public function mergedMetaMap(iterable $transactions): array
    {
        $items = collect($transactions)
            ->filter(fn ($transaction): bool => $transaction instanceof Transaction)
            ->values();

        if ($items->isEmpty()) {
            return [];
        }

        $grouped = $items->groupBy(fn (Transaction $transaction): string => strtolower(trim((string) $transaction->type)));
        $overlays = [];

        $loanRows = Loan::query()
            ->with('installments')
            ->whereIn('transaction_id', $grouped->get('loan', collect())->pluck('id')->all())
            ->get()
            ->keyBy('transaction_id');
        foreach ($loanRows as $transactionId => $loan) {
            $overlays[(int) $transactionId] = [
                'loan_status' => $loan->status,
                'offer_id' => $loan->offer_id,
                'offer_label' => $loan->offer_label,
                'loan_label' => $loan->offer_label,
                'principal_bdt' => (float) $loan->principal_bdt,
                'service_fee_bdt' => (float) $loan->service_fee_bdt,
                'total_repayable_bdt' => (float) $loan->total_repayable_bdt,
                'wallet_credit_amount' => (float) $loan->wallet_credit_amount,
                'wallet_credit_currency' => (string) $loan->wallet_credit_currency,
                'fx_rate' => (float) $loan->fx_rate_to_bdt,
                'interest_rate' => (float) $loan->annual_rate,
                'annual_rate' => (float) $loan->annual_rate,
                'monthly_installment_bdt' => (float) $loan->monthly_installment_bdt,
                'tenure_months' => (int) $loan->tenure_months,
                'next_due_at' => optional($loan->next_due_at)?->toIso8601String(),
                'maturity_at' => optional($loan->maturity_at)?->toIso8601String(),
                'timeline' => is_array($loan->timeline) ? $loan->timeline : null,
                'schedule' => $loan->installments->map(fn ($row) => [
                    'installment_no' => (int) $row->installment_no,
                    'due_at' => optional($row->due_at)?->toIso8601String(),
                    'total_due_bdt' => (float) $row->total_due_bdt,
                    'paid_bdt' => (float) $row->paid_bdt,
                    'remaining_due_bdt' => (float) $row->remaining_due_bdt,
                    'status' => (string) $row->status,
                    'paid_at' => optional($row->paid_at)?->toIso8601String(),
                ])->values()->all(),
            ];
        }

        $loanRepaymentRows = LoanRepayment::query()
            ->with('loan')
            ->whereIn('transaction_id', $grouped->get('loan_repayment', collect())->pluck('id')->all())
            ->get()
            ->keyBy('transaction_id');
        foreach ($loanRepaymentRows as $transactionId => $repayment) {
            $overlays[(int) $transactionId] = [
                'repayment_mode' => $repayment->mode,
                'mode' => $repayment->mode,
                'repayment_bdt' => (float) $repayment->repayment_bdt,
                'source_currency' => (string) $repayment->source_currency,
                'source_amount' => (float) $repayment->source_amount,
                'fx_rate' => (float) $repayment->fx_rate_to_bdt,
                'paid_installments' => is_array($repayment->paid_installments) ? $repayment->paid_installments : null,
                'parent_loan_reference' => $repayment->loan?->reference,
                'offer_label' => $repayment->loan?->offer_label,
                'loan_label' => $repayment->loan?->offer_label,
            ];
        }

        $this->hydrateGenericRows(
            MfsTransfer::query()->whereIn('transaction_id', $grouped->get('mfs', collect())->pluck('id')->all())->get(),
            fn (MfsTransfer $row): array => [
                'status' => $row->status,
                'provider' => $row->provider,
                'provider_name' => $row->provider,
                'provider_reference' => $row->provider_reference,
                'provider_transaction_id' => $row->provider_reference,
                'recipient_name' => $row->recipient_name,
                'account_number' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4),
                'masked_account_number' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4),
                'purpose' => $row->purpose,
                'source_currency' => $row->source_currency,
                'source_amount' => (float) $row->source_amount,
                'source_fee' => (float) $row->source_fee,
                'source_total_debit' => (float) $row->source_total_debit,
                'payout_currency' => $row->payout_currency,
                'payout_amount' => (float) $row->payout_amount,
                'recipient_gets' => (float) $row->payout_amount,
                'fx_rate' => (float) $row->fx_rate_to_payout,
                'timeline' => is_array($row->timeline) ? $row->timeline : null,
                'counterparty' => ['type' => 'MFS', 'name' => $row->recipient_name ?: $row->provider, 'mobile' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4)],
            ],
            $overlays,
        );

        $this->hydrateGenericRows(
            BillPayment::query()->whereIn('transaction_id', $grouped->get('bill_pay', collect())->pluck('id')->all())->get(),
            fn (BillPayment $row): array => [
                'status' => $row->status,
                'category' => $row->category,
                'biller_id' => $row->biller_id,
                'biller' => $row->biller_name,
                'bank_name' => $row->biller_name,
                'customer_name' => $row->customer_name,
                'account_number' => $this->identifierDisplay($row->account_number, $row->account_number_last4),
                'masked_account_number' => $this->identifierDisplay($row->account_number, $row->account_number_last4),
                'billing_month' => $row->billing_month,
                'source_currency' => $row->source_currency,
                'source_amount' => (float) $row->source_amount,
                'source_fee' => (float) $row->source_fee,
                'source_total_debit' => (float) $row->source_total_debit,
                'payout_currency' => $row->payout_currency,
                'payout_amount' => (float) $row->payout_amount,
                'recipient_gets' => (float) $row->payout_amount,
                'fx_rate' => (float) $row->fx_rate_to_payout,
                'timeline' => is_array($row->timeline) ? $row->timeline : null,
                'counterparty' => ['type' => 'BILLER', 'name' => $row->biller_name],
            ],
            $overlays,
        );

        $this->hydrateGenericRows(
            GiftCardOrder::query()->whereIn('transaction_id', $grouped->get('gift_card', collect())->pluck('id')->all())->get(),
            fn (GiftCardOrder $row): array => [
                'status' => $row->status,
                'gateway' => $row->provider,
                'provider_transaction_id' => $row->provider_reference,
                'provider_reference' => $row->provider_reference,
                'product_id' => $row->product_id,
                'product_name' => $row->product_name,
                'brand_name' => $row->brand_name,
                'category_name' => $row->category_name,
                'recipient_name' => $row->recipient_name,
                'recipient_email' => $this->emailDisplay($row->recipient_email, $row->recipient_email_masked),
                'quantity' => (int) $row->quantity,
                'source_currency' => $row->source_currency,
                'source_amount' => (float) $row->source_amount,
                'source_fee' => (float) $row->source_fee,
                'source_total_debit' => (float) $row->source_total_debit,
                'recipient_currency' => $row->recipient_currency,
                'recipient_total' => (float) $row->recipient_total,
                'recipient_gets' => (float) $row->recipient_total,
                'timeline' => is_array($row->timeline) ? $row->timeline : null,
            ],
            $overlays,
        );

        $this->hydrateGenericRows(
            AirtimeTopup::query()->whereIn('transaction_id', $grouped->get('airtime', collect())->pluck('id')->all())->get(),
            fn (AirtimeTopup $row): array => [
                'status' => $row->status,
                'gateway' => $row->provider,
                'provider_transaction_id' => $row->provider_reference,
                'provider_reference' => $row->provider_reference,
                'country_code' => $row->country_code,
                'operator_id' => $row->operator_id,
                'operator_name' => $row->operator_name,
                'phone_number' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4),
                'recipient_name' => $row->recipient_name,
                'wallet_currency' => $row->source_currency,
                'wallet_amount' => (float) $row->source_amount,
                'source_currency' => $row->source_currency,
                'source_amount' => (float) $row->source_amount,
                'source_fee' => (float) $row->source_fee,
                'source_total_debit' => (float) $row->source_total_debit,
                'delivered_currency' => $row->delivered_currency,
                'delivered_amount' => (float) $row->delivered_amount,
                'requested_currency' => $row->delivered_currency,
                'requested_amount' => (float) $row->delivered_amount,
                'timeline' => is_array($row->timeline) ? $row->timeline : null,
                'counterparty' => ['type' => 'AIRTIME', 'name' => $row->recipient_name ?: $row->operator_name, 'mobile' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4)],
            ],
            $overlays,
        );

        $this->hydrateGenericRows(
            EducationFeePayment::query()->whereIn('transaction_id', $grouped->get('education_fee', collect())->pluck('id')->all())->get(),
            fn (EducationFeePayment $row): array => [
                'status' => $row->status,
                'institution_id' => $row->institution_id,
                'institution' => $row->institution_name,
                'student_name' => $row->student_name,
                'student_id' => $this->identifierDisplay($row->student_identifier, $row->student_identifier_last4),
                'fee_type' => $row->fee_type,
                'source_currency' => $row->source_currency,
                'source_amount' => (float) $row->source_amount,
                'source_fee' => (float) $row->source_fee,
                'source_total_debit' => (float) $row->source_total_debit,
                'payout_currency' => $row->payout_currency,
                'payout_amount' => (float) $row->payout_amount,
                'recipient_gets' => (float) $row->payout_amount,
                'fx_rate' => (float) $row->fx_rate_to_payout,
                'timeline' => is_array($row->timeline) ? $row->timeline : null,
                'counterparty' => ['type' => 'INSTITUTION', 'name' => $row->institution_name],
            ],
            $overlays,
        );

        $this->hydrateGenericRows(
            MicrofinancePayment::query()->whereIn('transaction_id', $grouped->get('microfinance', collect())->pluck('id')->all())->get(),
            fn (MicrofinancePayment $row): array => [
                'status' => $row->status,
                'provider_id' => $row->institution_id,
                'provider_name' => $row->institution_name,
                'member_name' => $row->member_name,
                'member_id' => $this->identifierDisplay($row->member_identifier, $row->member_identifier_last4),
                'mobile_number' => $this->phoneDisplay($row->registered_mobile, $row->registered_mobile_last4),
                'branch_name' => $row->branch_name,
                'source_currency' => $row->source_currency,
                'source_amount' => (float) $row->source_amount,
                'source_fee' => (float) $row->source_fee,
                'source_total_debit' => (float) $row->source_total_debit,
                'payout_currency' => $row->payout_currency,
                'payout_amount' => (float) $row->payout_amount,
                'recipient_gets' => (float) $row->payout_amount,
                'fx_rate' => (float) $row->fx_rate_to_payout,
                'timeline' => is_array($row->timeline) ? $row->timeline : null,
                'counterparty' => ['type' => 'MFI', 'name' => $row->institution_name],
            ],
            $overlays,
        );

        $this->hydrateGenericRows(
            DonationPayment::query()->whereIn('transaction_id', $grouped->get('donation', collect())->pluck('id')->all())->get(),
            fn (DonationPayment $row): array => [
                'status' => $row->status,
                'campaign_id' => $row->campaign_id,
                'campaign_name' => $row->campaign_name,
                'cause' => $row->cause,
                'donor_name' => $row->donor_name,
                'donor_email' => $this->emailDisplay($row->donor_email, $row->donor_email_masked),
                'source_currency' => $row->source_currency,
                'source_amount' => (float) $row->source_amount,
                'source_fee' => (float) $row->source_fee,
                'source_total_debit' => (float) $row->source_total_debit,
                'campaign_currency' => $row->campaign_currency,
                'campaign_received_amount' => (float) $row->campaign_amount,
                'payout_currency' => $row->campaign_currency,
                'payout_amount' => (float) $row->campaign_amount,
                'recipient_gets' => (float) $row->campaign_amount,
                'fx_rate' => (float) $row->fx_rate_to_campaign,
                'timeline' => is_array($row->timeline) ? $row->timeline : null,
                'counterparty' => ['type' => 'CAMPAIGN', 'name' => $row->campaign_name],
            ],
            $overlays,
        );

        $merged = [];
        foreach ($items as $transaction) {
            $base = is_array($transaction->meta) ? $transaction->meta : [];
            $merged[$transaction->id] = array_replace_recursive($base, $overlays[$transaction->id] ?? []);
        }

        return $merged;
    }

    /**
     * @return array<string, mixed>
     */
    public function mergedMeta(Transaction $transaction): array
    {
        $base = is_array($transaction->meta) ? $transaction->meta : [];
        $overlay = $this->domainMeta($transaction);

        return array_replace_recursive($base, $overlay);
    }

    /**
     * @return array<string, mixed>
     */
    private function domainMeta(Transaction $transaction): array
    {
        return match (strtolower(trim((string) $transaction->type))) {
            'loan' => $this->loanMeta($transaction),
            'loan_repayment' => $this->loanRepaymentMeta($transaction),
            'mfs' => $this->mfsMeta($transaction),
            'bill_pay' => $this->billPayMeta($transaction),
            'gift_card' => $this->giftCardMeta($transaction),
            'airtime' => $this->airtimeMeta($transaction),
            'education_fee' => $this->educationFeeMeta($transaction),
            'microfinance' => $this->microfinanceMeta($transaction),
            'donation' => $this->donationMeta($transaction),
            default => [],
        };
    }

    /**
     * @return array<string, mixed>
     */
    private function loanMeta(Transaction $transaction): array
    {
        $loan = Loan::query()->where('transaction_id', $transaction->id)->first();
        if (! $loan instanceof Loan) {
            return [];
        }

        return [
            'loan_status' => $loan->status,
            'offer_id' => $loan->offer_id,
            'offer_label' => $loan->offer_label,
            'loan_label' => $loan->offer_label,
            'principal_bdt' => (float) $loan->principal_bdt,
            'service_fee_bdt' => (float) $loan->service_fee_bdt,
            'total_repayable_bdt' => (float) $loan->total_repayable_bdt,
            'wallet_credit_amount' => (float) $loan->wallet_credit_amount,
            'wallet_credit_currency' => (string) $loan->wallet_credit_currency,
            'fx_rate' => (float) $loan->fx_rate_to_bdt,
            'interest_rate' => (float) $loan->annual_rate,
            'annual_rate' => (float) $loan->annual_rate,
            'monthly_installment_bdt' => (float) $loan->monthly_installment_bdt,
            'tenure_months' => (int) $loan->tenure_months,
            'next_due_at' => optional($loan->next_due_at)?->toIso8601String(),
            'maturity_at' => optional($loan->maturity_at)?->toIso8601String(),
            'timeline' => is_array($loan->timeline) ? $loan->timeline : null,
            'schedule' => $loan->installments()
                ->get()
                ->map(fn ($row) => [
                    'installment_no' => (int) $row->installment_no,
                    'due_at' => optional($row->due_at)?->toIso8601String(),
                    'total_due_bdt' => (float) $row->total_due_bdt,
                    'paid_bdt' => (float) $row->paid_bdt,
                    'remaining_due_bdt' => (float) $row->remaining_due_bdt,
                    'status' => (string) $row->status,
                    'paid_at' => optional($row->paid_at)?->toIso8601String(),
                ])
                ->values()
                ->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function loanRepaymentMeta(Transaction $transaction): array
    {
        $repayment = LoanRepayment::query()->with('loan')->where('transaction_id', $transaction->id)->first();
        if (! $repayment instanceof LoanRepayment) {
            return [];
        }

        return [
            'repayment_mode' => $repayment->mode,
            'mode' => $repayment->mode,
            'repayment_bdt' => (float) $repayment->repayment_bdt,
            'source_currency' => (string) $repayment->source_currency,
            'source_amount' => (float) $repayment->source_amount,
            'fx_rate' => (float) $repayment->fx_rate_to_bdt,
            'paid_installments' => is_array($repayment->paid_installments) ? $repayment->paid_installments : null,
            'parent_loan_reference' => $repayment->loan?->reference,
            'offer_label' => $repayment->loan?->offer_label,
            'loan_label' => $repayment->loan?->offer_label,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mfsMeta(Transaction $transaction): array
    {
        $row = MfsTransfer::query()->where('transaction_id', $transaction->id)->first();
        if (! $row instanceof MfsTransfer) {
            return [];
        }

        return [
            'status' => $row->status,
            'provider' => $row->provider,
            'provider_name' => $row->provider,
            'provider_reference' => $row->provider_reference,
            'provider_transaction_id' => $row->provider_reference,
            'recipient_name' => $row->recipient_name,
            'account_number' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4),
            'masked_account_number' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4),
            'purpose' => $row->purpose,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'payout_currency' => $row->payout_currency,
            'payout_amount' => (float) $row->payout_amount,
            'recipient_gets' => (float) $row->payout_amount,
            'fx_rate' => (float) $row->fx_rate_to_payout,
            'timeline' => is_array($row->timeline) ? $row->timeline : null,
            'counterparty' => [
                'type' => 'MFS',
                'name' => $row->recipient_name ?: $row->provider,
                'mobile' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function billPayMeta(Transaction $transaction): array
    {
        $row = BillPayment::query()->where('transaction_id', $transaction->id)->first();
        if (! $row instanceof BillPayment) {
            return [];
        }

        return [
            'status' => $row->status,
            'category' => $row->category,
            'biller_id' => $row->biller_id,
            'biller' => $row->biller_name,
            'bank_name' => $row->biller_name,
            'customer_name' => $row->customer_name,
            'account_number' => $this->identifierDisplay($row->account_number, $row->account_number_last4),
            'masked_account_number' => $this->identifierDisplay($row->account_number, $row->account_number_last4),
            'billing_month' => $row->billing_month,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'payout_currency' => $row->payout_currency,
            'payout_amount' => (float) $row->payout_amount,
            'recipient_gets' => (float) $row->payout_amount,
            'fx_rate' => (float) $row->fx_rate_to_payout,
            'timeline' => is_array($row->timeline) ? $row->timeline : null,
            'counterparty' => [
                'type' => 'BILLER',
                'name' => $row->biller_name,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function giftCardMeta(Transaction $transaction): array
    {
        $row = GiftCardOrder::query()->where('transaction_id', $transaction->id)->first();
        if (! $row instanceof GiftCardOrder) {
            return [];
        }

        return [
            'status' => $row->status,
            'gateway' => $row->provider,
            'provider_transaction_id' => $row->provider_reference,
            'provider_reference' => $row->provider_reference,
            'product_id' => $row->product_id,
            'product_name' => $row->product_name,
            'brand_name' => $row->brand_name,
            'category_name' => $row->category_name,
            'recipient_name' => $row->recipient_name,
            'recipient_email' => $this->emailDisplay($row->recipient_email, $row->recipient_email_masked),
            'quantity' => (int) $row->quantity,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'recipient_currency' => $row->recipient_currency,
            'recipient_total' => (float) $row->recipient_total,
            'recipient_gets' => (float) $row->recipient_total,
            'timeline' => is_array($row->timeline) ? $row->timeline : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function airtimeMeta(Transaction $transaction): array
    {
        $row = AirtimeTopup::query()->where('transaction_id', $transaction->id)->first();
        if (! $row instanceof AirtimeTopup) {
            return [];
        }

        return [
            'status' => $row->status,
            'gateway' => $row->provider,
            'provider_transaction_id' => $row->provider_reference,
            'provider_reference' => $row->provider_reference,
            'country_code' => $row->country_code,
            'operator_id' => $row->operator_id,
            'operator_name' => $row->operator_name,
            'phone_number' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4),
            'recipient_name' => $row->recipient_name,
            'wallet_currency' => $row->source_currency,
            'wallet_amount' => (float) $row->source_amount,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'delivered_currency' => $row->delivered_currency,
            'delivered_amount' => (float) $row->delivered_amount,
            'requested_currency' => $row->delivered_currency,
            'requested_amount' => (float) $row->delivered_amount,
            'timeline' => is_array($row->timeline) ? $row->timeline : null,
            'counterparty' => [
                'type' => 'AIRTIME',
                'name' => $row->recipient_name ?: $row->operator_name,
                'mobile' => $this->phoneDisplay($row->recipient_mobile, $row->recipient_mobile_last4),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function educationFeeMeta(Transaction $transaction): array
    {
        $row = EducationFeePayment::query()->where('transaction_id', $transaction->id)->first();
        if (! $row instanceof EducationFeePayment) {
            return [];
        }

        return [
            'status' => $row->status,
            'institution_id' => $row->institution_id,
            'institution' => $row->institution_name,
            'student_name' => $row->student_name,
            'student_id' => $this->identifierDisplay($row->student_identifier, $row->student_identifier_last4),
            'fee_type' => $row->fee_type,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'payout_currency' => $row->payout_currency,
            'payout_amount' => (float) $row->payout_amount,
            'recipient_gets' => (float) $row->payout_amount,
            'fx_rate' => (float) $row->fx_rate_to_payout,
            'timeline' => is_array($row->timeline) ? $row->timeline : null,
            'counterparty' => [
                'type' => 'INSTITUTION',
                'name' => $row->institution_name,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function microfinanceMeta(Transaction $transaction): array
    {
        $row = MicrofinancePayment::query()->where('transaction_id', $transaction->id)->first();
        if (! $row instanceof MicrofinancePayment) {
            return [];
        }

        return [
            'status' => $row->status,
            'provider_id' => $row->institution_id,
            'provider_name' => $row->institution_name,
            'member_name' => $row->member_name,
            'member_id' => $this->identifierDisplay($row->member_identifier, $row->member_identifier_last4),
            'mobile_number' => $this->phoneDisplay($row->registered_mobile, $row->registered_mobile_last4),
            'branch_name' => $row->branch_name,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'payout_currency' => $row->payout_currency,
            'payout_amount' => (float) $row->payout_amount,
            'recipient_gets' => (float) $row->payout_amount,
            'fx_rate' => (float) $row->fx_rate_to_payout,
            'timeline' => is_array($row->timeline) ? $row->timeline : null,
            'counterparty' => [
                'type' => 'MFI',
                'name' => $row->institution_name,
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function donationMeta(Transaction $transaction): array
    {
        $row = DonationPayment::query()->where('transaction_id', $transaction->id)->first();
        if (! $row instanceof DonationPayment) {
            return [];
        }

        return [
            'status' => $row->status,
            'campaign_id' => $row->campaign_id,
            'campaign_name' => $row->campaign_name,
            'cause' => $row->cause,
            'donor_name' => $row->donor_name,
            'donor_email' => $this->emailDisplay($row->donor_email, $row->donor_email_masked),
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'campaign_currency' => $row->campaign_currency,
            'campaign_received_amount' => (float) $row->campaign_amount,
            'payout_currency' => $row->campaign_currency,
            'payout_amount' => (float) $row->campaign_amount,
            'recipient_gets' => (float) $row->campaign_amount,
            'fx_rate' => (float) $row->fx_rate_to_campaign,
            'timeline' => is_array($row->timeline) ? $row->timeline : null,
            'counterparty' => [
                'type' => 'CAMPAIGN',
                'name' => $row->campaign_name,
            ],
        ];
    }

    private function mask(?string $value): ?string
    {
        $clean = trim((string) $value);
        if ($clean === '') {
            return null;
        }

        $length = strlen($clean);
        if ($length <= 4) {
            return str_repeat('*', max($length - 1, 1)).substr($clean, -1);
        }

        return substr($clean, 0, 3).str_repeat('*', max($length - 5, 2)).substr($clean, -2);
    }

    private function phoneDisplay(?string $value, ?string $last4 = null): ?string
    {
        $clean = trim((string) $value);
        if ($clean === '') {
            return null;
        }

        if ($last4 !== null && $last4 !== '') {
            return str_repeat('*', max(strlen($clean) - strlen($last4), 4)).$last4;
        }

        return $this->mask($clean);
    }

    private function identifierDisplay(?string $value, ?string $last4 = null): ?string
    {
        $clean = trim((string) $value);
        if ($clean === '') {
            return null;
        }

        if ($last4 !== null && $last4 !== '') {
            return str_repeat('*', max(strlen($clean) - strlen($last4), 4)).$last4;
        }

        return $this->mask($clean);
    }

    private function emailDisplay(?string $value, ?string $masked = null): ?string
    {
        $clean = trim((string) $value);
        if ($masked !== null && trim($masked) !== '') {
            return trim($masked);
        }

        if ($clean === '' || ! str_contains($clean, '@')) {
            return null;
        }

        [$local, $domain] = explode('@', $clean, 2);
        $visible = substr($local, 0, min(2, strlen($local)));

        return $visible.str_repeat('*', max(strlen($local) - strlen($visible), 0)).'@'.$domain;
    }

    /**
     * @param  iterable<object>  $rows
     * @param  callable(object): array<string, mixed>  $mapper
     * @param  array<int, array<string, mixed>>  $overlays
     */
    private function hydrateGenericRows(iterable $rows, callable $mapper, array &$overlays): void
    {
        foreach ($rows as $row) {
            $transactionId = (int) ($row->transaction_id ?? 0);
            if ($transactionId <= 0) {
                continue;
            }
            $overlays[$transactionId] = $mapper($row);
        }
    }
}
