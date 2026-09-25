<?php

namespace App\Services;

use App\Models\AirtimeTopup;
use App\Models\BillPayment;
use App\Models\EducationFeePayment;
use App\Models\MfsTransfer;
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
            'mfs' => $this->mfsMeta($transaction),
            'bill_pay' => $this->billPayMeta($transaction),
            'airtime' => $this->airtimeMeta($transaction),
            'education_fee' => $this->educationFeeMeta($transaction),
            default => [],
        };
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
