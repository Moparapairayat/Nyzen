<?php

namespace App\Http\Controllers\Api\Concerns;

use App\Models\Transaction;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

/**
 * An airtime, wallet or school payment transaction as the app shows it.
 */
trait PresentsServiceTransactions
{
    /**
     * @return array<string, mixed>
     */
    private function serializeTransaction(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];
        $statusText = (string) Str::of((string) $tx->status)->replace(['_', '-'], ' ')->title();
        $detailsParts = array_values(array_filter([
            $meta['offer_label'] ?? null,
            $meta['institution'] ?? null,
            $meta['provider_name'] ?? $meta['provider'] ?? null,
            $meta['fee_type'] ?? null,
            $meta['payment_type'] ?? null,
            $meta['student_id'] ?? null,
            $meta['member_id'] ?? null,
            $meta['corridor_country'] ?? null,
            $meta['recipient_name'] ?? null,
            $meta['delivery_method_label'] ?? null,
            data_get($meta, 'counterparty.name'),
        ], static fn ($value): bool => is_string($value) && trim($value) !== ''));
        $details = implode(' | ', $detailsParts);
        $title = (string) Str::of((string) $tx->type)->replace(['_', '-'], ' ')->title();
        $sourceCurrency = (string) ($meta['source_currency'] ?? $tx->currency);
        $payoutCurrency = (string) ($meta['payout_currency'] ?? $tx->currency);
        $sourceAmount = round((float) ($meta['source_amount'] ?? $tx->amount), 2);
        $sourceFee = round((float) ($meta['source_fee'] ?? $tx->fee), 2);
        $sourceTotalDebit = round((float) ($meta['source_total_debit'] ?? abs((float) $tx->net_amount)), 2);
        $recipientGets = round((float) ($meta['recipient_gets'] ?? $meta['payout_amount'] ?? $tx->amount), 2);
        $schedule = is_array($meta['schedule'] ?? null) ? array_values((array) $meta['schedule']) : [];
        $loanSchedule = collect($schedule)
            ->map(function ($row): array {
                $item = is_array($row) ? $row : [];
                $totalDue = round((float) ($item['total_due_bdt'] ?? 0), 2);
                $paidAmount = round((float) ($item['paid_amount_bdt'] ?? 0), 2);
                $remainingDue = round(max(0, $totalDue - $paidAmount), 2);
                $dueAt = trim((string) ($item['due_at'] ?? ''));

                if ($remainingDue <= 0) {
                    $status = 'paid';
                } elseif ($dueAt !== '') {
                    try {
                        $dueDate = Carbon::parse($dueAt)->startOfDay();
                        if ($dueDate->lt(now()->startOfDay())) {
                            $status = 'overdue';
                        } elseif ($dueDate->lte(now()->startOfDay())) {
                            $status = 'due';
                        } else {
                            $status = 'upcoming';
                        }
                    } catch (\Throwable) {
                        $status = 'upcoming';
                    }
                } else {
                    $status = 'upcoming';
                }

                $item['status'] = $status;
                $item['paid_amount_bdt'] = $paidAmount;
                $item['remaining_due_bdt'] = $remainingDue;

                return $item;
            })
            ->values();
        $nextInstallment = $loanSchedule->first(fn (array $item): bool => (float) ($item['remaining_due_bdt'] ?? 0) > 0);
        $overdueAmountBdt = round($loanSchedule
            ->filter(fn (array $item): bool => (string) ($item['status'] ?? '') === 'overdue')
            ->sum(fn (array $item): float => (float) ($item['remaining_due_bdt'] ?? 0)), 2);
        $nextDueAmountBdt = round((float) ($nextInstallment['remaining_due_bdt'] ?? 0), 2);
        $repaidInstallments = $loanSchedule->filter(fn (array $item): bool => (string) ($item['status'] ?? '') === 'paid')->count();
        $timeline = is_array($meta['timeline'] ?? null)
            ? $meta['timeline']
            : (is_array($meta['disbursement_timeline'] ?? null) ? $meta['disbursement_timeline'] : []);

        return [
            'id' => $tx->id,
            'reference' => $tx->tx_ref,
            'trx' => $tx->tx_ref,
            'trx_type' => strtolower((string) $tx->direction) === 'debit' ? '-' : '+',
            'direction' => $tx->direction,
            'amount' => (float) $tx->amount,
            'fee' => (float) $tx->fee,
            'net_amount' => (float) $tx->net_amount,
            'charge' => (float) $tx->fee,
            'total_amount' => $sourceTotalDebit,
            'final_amount' => $recipientGets,
            'currency' => (string) $tx->currency,
            'type' => $tx->type,
            'status' => $tx->status,
            'status_text' => $statusText,
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->diffForHumans(),
            'note' => $meta['note'] ?? $tx->description,
            'remark' => $tx->type,
            'details' => $details !== '' ? $details : $title,
            'institution' => $meta['institution'] ?? null,
            'institution_id' => $meta['institution_id'] ?? null,
            'institution_code' => $meta['institution_code'] ?? null,
            'institution_location' => $meta['institution_location'] ?? null,
            'provider' => $meta['provider'] ?? null,
            'provider_id' => $meta['provider_id'] ?? null,
            'provider_name' => $meta['provider_name'] ?? $meta['provider'] ?? null,
            'provider_code' => $meta['provider_code'] ?? null,
            'provider_location' => $meta['provider_location'] ?? null,
            'provider_color' => $meta['provider_color'] ?? null,
            'provider_icon' => $meta['provider_icon'] ?? null,
            'account_number' => $meta['account_number'] ?? null,
            'masked_account_number' => $meta['masked_account_number'] ?? null,
            'destination_type' => $meta['destination_type'] ?? null,
            'destination_identifier' => $meta['destination_identifier'] ?? null,
            'masked_destination_identifier' => $meta['masked_destination_identifier'] ?? null,
            'destination_name' => $meta['destination_name'] ?? null,
            'collection_window' => $meta['collection_window'] ?? null,
            'field_hint' => $meta['field_hint'] ?? null,
            'wallet_type' => $meta['wallet_type'] ?? null,
            'service_type' => $meta['service_type'] ?? null,
            'service_type_label' => $meta['service_type_label'] ?? null,
            'member_id' => $meta['member_id'] ?? null,
            'member_name' => $meta['member_name'] ?? null,
            'mobile_number' => $meta['mobile_number'] ?? null,
            'masked_mobile_number' => $meta['masked_mobile_number'] ?? null,
            'national_id' => $meta['national_id'] ?? null,
            'masked_national_id' => $meta['masked_national_id'] ?? null,
            'branch_name' => $meta['branch_name'] ?? null,
            'payment_type' => $meta['payment_type'] ?? null,
            'payment_type_label' => $meta['payment_type_label'] ?? null,
            'member_reference_label' => $meta['member_reference_label'] ?? 'Member ID',
            'fee_type' => $meta['fee_type'] ?? null,
            'student_id' => $meta['student_id'] ?? null,
            'student_name' => $meta['student_name'] ?? null,
            'program' => $meta['program'] ?? null,
            'academic_session' => $meta['academic_session'] ?? null,
            'student_reference_label' => $meta['student_reference_label'] ?? 'Student ID',
            'source_currency' => $sourceCurrency,
            'source_amount' => $sourceAmount,
            'source_fee' => $sourceFee,
            'source_total_debit' => $sourceTotalDebit,
            'payout_currency' => $payoutCurrency,
            'payout_amount' => round((float) ($meta['payout_amount'] ?? $tx->amount), 2),
            'recipient_gets' => $recipientGets,
            'fx_rate' => isset($meta['fx_rate']) ? (float) $meta['fx_rate'] : null,
            'fx_label' => $meta['fx_label'] ?? null,
            'settlement_eta' => $meta['settlement_eta'] ?? null,
            'timeline' => $timeline,
            'last_status_code' => $meta['last_status_code'] ?? null,
            'last_status_note' => $meta['last_status_note'] ?? null,
            'last_status_update_at' => $meta['last_status_update_at'] ?? null,
            'corridor_id' => $meta['corridor_id'] ?? null,
            'corridor_name' => $meta['corridor_name'] ?? null,
            'corridor_country' => $meta['corridor_country'] ?? null,
            'corridor_country_code' => $meta['corridor_country_code'] ?? null,
            'delivery_method' => $meta['delivery_method'] ?? null,
            'delivery_method_label' => $meta['delivery_method_label'] ?? null,
            'recipient_name' => $meta['recipient_name'] ?? null,
            'recipient_phone' => $meta['recipient_phone'] ?? null,
            'recipient_address' => $meta['recipient_address'] ?? null,
            'payout_account' => $meta['payout_account'] ?? null,
            'masked_payout_account' => $meta['masked_payout_account'] ?? null,
            'payout_provider' => $meta['payout_provider'] ?? null,
            'purpose' => $meta['purpose'] ?? null,
            'label' => $meta['offer_label'] ?? null,
            'offer_id' => $meta['offer_id'] ?? null,
            'product_code' => $meta['product_code'] ?? null,
            'principal_bdt' => isset($meta['principal_bdt']) ? (float) $meta['principal_bdt'] : null,
            'principal_currency' => $meta['principal_currency'] ?? null,
            'wallet_credit_amount' => isset($meta['wallet_credit_amount']) ? (float) $meta['wallet_credit_amount'] : null,
            'wallet_credit_currency' => $meta['wallet_credit_currency'] ?? null,
            'service_fee_bdt' => isset($meta['service_fee_bdt']) ? (float) $meta['service_fee_bdt'] : null,
            'service_fee' => isset($meta['service_fee_bdt']) ? (float) $meta['service_fee_bdt'] : null,
            'service_fee_currency' => $meta['service_fee_currency'] ?? null,
            'interest_rate' => isset($meta['interest_rate']) ? (float) $meta['interest_rate'] : null,
            'interest_rate_period' => $meta['interest_rate_period'] ?? null,
            'tenure_months' => isset($meta['tenure_months']) ? (int) $meta['tenure_months'] : null,
            'monthly_installment' => isset($meta['monthly_installment_bdt']) ? (float) $meta['monthly_installment_bdt'] : null,
            'monthly_installment_currency' => $meta['monthly_installment_currency'] ?? null,
            'total_repayable' => isset($meta['total_repayable_bdt']) ? (float) $meta['total_repayable_bdt'] : null,
            'total_repayable_currency' => $meta['total_repayable_currency'] ?? null,
            'remaining_balance_bdt' => isset($meta['remaining_balance_bdt']) ? (float) $meta['remaining_balance_bdt'] : null,
            'remaining_balance_currency' => $meta['remaining_balance_currency'] ?? null,
            'next_due_at' => $meta['next_due_at'] ?? null,
            'maturity_at' => $meta['maturity_at'] ?? null,
            'processing_model' => $meta['processing_model'] ?? null,
            'auto_pay' => isset($meta['auto_pay']) ? (bool) $meta['auto_pay'] : null,
            'score' => isset($meta['score']) ? (int) $meta['score'] : null,
            'loan_status' => $meta['loan_status'] ?? null,
            'schedule' => $loanSchedule->all(),
            'repaid_installments' => $repaidInstallments,
            'remaining_installments' => $loanSchedule->count() - $repaidInstallments,
            'next_due_amount_bdt' => $nextDueAmountBdt,
            'overdue_amount_bdt' => $overdueAmountBdt,
            'paid_at' => $meta['paid_at'] ?? null,
            'closed_at' => $meta['closed_at'] ?? null,
            'last_repayment_at' => $meta['last_repayment_at'] ?? null,
            'last_repayment_reference' => $meta['last_repayment_reference'] ?? null,
            'meta' => $meta,
            'other_data' => [
                'title' => $meta['offer_label'] ?? $title,
                'subtitle' => $meta['institution'] ?? data_get($meta, 'counterparty.name'),
                'note' => $meta['note'] ?? $tx->description,
            ],
        ];
    }
}
