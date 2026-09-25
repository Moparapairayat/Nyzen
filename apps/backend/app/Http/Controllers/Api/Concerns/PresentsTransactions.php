<?php

namespace App\Http\Controllers\Api\Concerns;

use App\Models\Transaction;
use Illuminate\Support\Str;

/**
 * A ledger transaction as the app shows it.
 */
trait PresentsTransactions
{
    /**
     * @return array<string, mixed>
     */
    private function serializeTransaction(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];
        $statusText = $this->humanizeTransactionStatus((string) $tx->status);
        $trxType = strtolower((string) $tx->direction) === 'debit' ? '-' : '+';
        $detailsParts = array_values(array_filter([
            isset($meta['category']) ? (string) Str::of((string) $meta['category'])->replace('_', ' ')->title() : null,
            isset($meta['biller']) ? (string) $meta['biller'] : null,
            isset($meta['account_number']) ? (string) $meta['account_number'] : null,
            data_get($meta, 'counterparty.name'),
            data_get($meta, 'counterparty.username') ? '@'.ltrim((string) data_get($meta, 'counterparty.username'), '@') : null,
            data_get($meta, 'counterparty.mobile'),
        ], static fn ($value): bool => is_string($value) && trim($value) !== ''));
        $details = implode(' | ', $detailsParts);
        $title = (string) Str::of((string) $tx->type)->replace('_', ' ')->replace('-', ' ')->title();
        $note = $meta['note'] ?? $tx->description;
        $sourceCurrency = (string) ($meta['source_currency'] ?? $tx->currency);
        $payoutCurrency = (string) ($meta['payout_currency'] ?? $tx->currency);
        $sourceAmount = round((float) ($meta['source_amount'] ?? $tx->amount), 2);
        $sourceFee = round((float) ($meta['source_fee'] ?? $tx->fee), 2);
        $sourceTotalDebit = round((float) ($meta['source_total_debit'] ?? $tx->net_amount), 2);
        $recipientGets = round((float) ($meta['recipient_gets'] ?? $meta['payout_amount'] ?? $tx->amount), 2);

        return [
            'id' => $tx->id,
            'reference' => $tx->tx_ref,
            'trx' => $tx->tx_ref,
            'trx_type' => $trxType,
            'direction' => $tx->direction,
            'amount' => (float) $tx->amount,
            'charge' => (float) $tx->fee,
            'fee' => (float) $tx->fee,
            'total_amount' => $sourceTotalDebit,
            'final_amount' => $recipientGets,
            'net_amount' => (float) $tx->net_amount,
            'currency' => (string) $tx->currency,
            'type' => $tx->type,
            'remark' => $tx->type,
            'status' => $tx->status,
            'status_text' => $statusText,
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->diffForHumans(),
            'posted_at' => optional($tx->created_at)?->toIso8601String(),
            'note' => $note,
            'details' => $details !== '' ? $details : $note,
            'counterparty' => $meta['counterparty'] ?? null,
            'bill_payment_id' => $tx->type === 'bill_pay' ? 'bill-'.$tx->id : null,
            'category' => $meta['category'] ?? null,
            'biller' => $meta['biller'] ?? null,
            'biller_id' => $meta['biller_id'] ?? null,
            'biller_code' => $meta['biller_code'] ?? null,
            'account_number' => $meta['account_number'] ?? null,
            'customer_name' => $meta['customer_name'] ?? null,
            'billing_month' => $meta['billing_month'] ?? null,
            'customer_reference_label' => $meta['customer_reference_label'] ?? null,
            'source_currency' => $sourceCurrency,
            'source_amount' => $sourceAmount,
            'source_fee' => $sourceFee,
            'source_total_debit' => $sourceTotalDebit,
            'payout_currency' => $payoutCurrency,
            'payout_amount' => round((float) ($meta['payout_amount'] ?? $tx->amount), 2),
            'recipient_gets' => $recipientGets,
            'fx_rate' => $meta['fx_rate'] ?? null,
            'fx_label' => $meta['fx_label'] ?? null,
            'settlement_eta' => $meta['settlement_eta'] ?? null,
            'timeline' => $meta['timeline'] ?? [],
            'other_data' => [
                'title' => $title,
                'subtitle' => $details !== '' ? $details : $statusText,
                'note' => $note,
                'message' => $meta['fx_label'] ?? null,
            ],
            'metadata' => $meta,
            'coupon' => [
                'coupon_code' => $meta['coupon_code'] ?? null,
                'coupon_discount' => $meta['coupon_discount'] ?? null,
                'original_amount' => $meta['original_amount'] ?? null,
            ],
        ];
    }

    private function humanizeTransactionStatus(string $status): string
    {
        $normalized = trim($status);
        if ($normalized === '') {
            return 'Processing';
        }

        return (string) Str::of(strtolower($normalized))
            ->replace('_', ' ')
            ->replace('-', ' ')
            ->title();
    }
}
