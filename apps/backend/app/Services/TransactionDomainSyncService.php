<?php

namespace App\Services;

use App\Models\AirtimeTopup;
use App\Models\BillPayment;
use App\Models\EducationFeePayment;
use App\Models\MfsTransfer;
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
            'mfs' => $this->syncMfsTransfer($transaction),
            'bill_pay' => $this->syncBillPayment($transaction),
            'airtime' => $this->syncAirtimeTopup($transaction),
            'education_fee' => $this->syncEducationFeePayment($transaction),
            default => null,
        };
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
