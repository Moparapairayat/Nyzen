<?php

namespace App\Http\Controllers\Api\Concerns;

use App\Models\BillPayment;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Payment and bill history, read from the ledger or the payment records behind it.
 */
trait ListsPaymentHistory
{
    private function historyByType(Request $request, string $type, string $key): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = $this->operationalQueryForType($request->user(), $type);
        if ($query !== null) {
            if (! empty($validated['status'])) {
                $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
            }
            if (! empty($validated['currency'])) {
                $query->where(function ($builder) use ($validated): void {
                    $currency = strtoupper((string) $validated['currency']);
                    $builder->whereRaw('UPPER(source_currency) = ?', [$currency])
                        ->orWhereRaw('UPPER(payout_currency) = ?', [$currency]);
                });
            }

            $rows = $query->paginate($limit);

            return response()->json([
                $key => collect($rows->items())
                    ->map(fn ($row) => $this->serializeOperationalHistoryRow($type, $row))
                    ->filter(fn ($row): bool => is_array($row))
                    ->values(),
                'pagination' => [
                    'current_page' => $rows->currentPage(),
                    'last_page' => $rows->lastPage(),
                    'total' => $rows->total(),
                    'per_page' => $rows->perPage(),
                ],
            ]);
        }

        $transactionQuery = $request->user()->transactions()
            ->where('type', $type)
            ->latest('id');
        if (! empty($validated['status'])) {
            $transactionQuery->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['currency'])) {
            $transactionQuery->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }

        $rows = $transactionQuery->paginate($limit);

        return response()->json([
            $key => collect($rows->items())->map(fn (Transaction $tx) => $this->serializeTransaction($tx))->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    private function operationalQueryForType(User $user, string $type)
    {
        $modelClass = match ($type) {
            'bill_pay' => BillPayment::class,
            default => null,
        };

        if ($modelClass === null) {
            return null;
        }

        return $modelClass::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->latest('id');
    }

    /**
     * @return array<string, mixed>|null
     */
    private function serializeOperationalHistoryRow(string $type, mixed $row): ?array
    {
        if ($type === 'bill_pay' && $row instanceof BillPayment) {
            return $this->serializeBillPayRecord($row);
        }

        $tx = $row->transaction ?? null;
        if (! $tx instanceof Transaction) {
            return null;
        }

        return $this->serializeTransaction($tx);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBillPayRecentRow(BillPayment $row): array
    {
        $tx = $row->transaction;
        if ($tx instanceof Transaction) {
            return $this->serializeBillPayRecord($row);
        }

        return [
            'bill_payment_id' => 'bill-'.$row->id,
            'trx' => $row->reference,
            'reference' => $row->reference,
            'category' => (string) $row->category,
            'biller' => (string) $row->biller_name,
            'biller_id' => (string) ($row->biller_id ?? ''),
            'account_number' => (string) $row->account_number,
            'customer_name' => (string) ($row->customer_name ?? ''),
            'billing_month' => (string) ($row->billing_month ?? ''),
            'amount' => round((float) $row->payout_amount, 2),
            'currency' => (string) $row->payout_currency,
            'wallet_amount' => round((float) $row->source_total_debit, 2),
            'wallet_currency' => (string) $row->source_currency,
            'created_at' => optional($row->created_at)?->toIso8601String(),
            'created_at_diff' => optional($row->created_at)?->diffForHumans(),
            'status' => strtoupper((string) $row->status),
            'status_text' => $this->humanizeTransactionStatus((string) $row->status),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBillPayRecord(BillPayment $row): array
    {
        $tx = $row->transaction;
        if (! $tx instanceof Transaction) {
            return $this->serializeBillPayRecentRow($row);
        }

        $payload = $this->serializeBillPayRecordFromMeta($tx);
        $payload['bill_payment_id'] = 'bill-'.$row->id;
        $payload['reference'] = $row->reference ?: $tx->tx_ref;
        $payload['trx'] = $row->reference ?: $tx->tx_ref;
        $payload['category'] = (string) ($row->category ?: ($payload['category'] ?? ''));
        $payload['biller'] = (string) ($row->biller_name ?: ($payload['biller'] ?? ''));
        $payload['biller_id'] = (string) ($row->biller_id ?: ($payload['biller_id'] ?? ''));
        $payload['account_number'] = (string) ($row->account_number ?: ($payload['account_number'] ?? ''));
        $payload['customer_name'] = (string) ($row->customer_name ?: ($payload['customer_name'] ?? ''));
        $payload['billing_month'] = (string) ($row->billing_month ?: ($payload['billing_month'] ?? ''));
        $payload['amount'] = round((float) $row->payout_amount, 2);
        $payload['bill_amount'] = round((float) $row->payout_amount, 2);
        $payload['bill_currency'] = (string) $row->payout_currency;
        $payload['wallet_debit_amount'] = round((float) $row->source_total_debit, 2);
        $payload['wallet_debit_currency'] = (string) $row->source_currency;
        $payload['fee'] = round((float) $row->source_fee, 2);
        $payload['net_amount'] = round((float) $row->payout_amount, 2);
        $payload['timeline'] = is_array($row->timeline) ? $row->timeline : ($payload['timeline'] ?? []);

        return $payload;
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBillPayRecordFromMeta(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];

        return [
            'bill_payment_id' => 'bill-'.$tx->id,
            'trx' => $tx->tx_ref,
            'reference' => $tx->tx_ref,
            'category' => (string) ($meta['category'] ?? ''),
            'biller' => (string) ($meta['biller'] ?? ''),
            'biller_id' => (string) ($meta['biller_id'] ?? ''),
            'account_number' => (string) ($meta['account_number'] ?? ''),
            'customer_name' => (string) ($meta['customer_name'] ?? ''),
            'billing_month' => (string) ($meta['billing_month'] ?? ''),
            'amount' => round((float) ($meta['payout_amount'] ?? $tx->amount), 2),
            'currency' => (string) ($meta['payout_currency'] ?? 'BDT'),
            'wallet_amount' => round((float) ($meta['source_total_debit'] ?? $tx->net_amount), 2),
            'wallet_currency' => (string) ($meta['source_currency'] ?? $tx->currency),
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->diffForHumans(),
            'status' => strtoupper((string) $tx->status),
            'status_text' => $this->humanizeTransactionStatus((string) $tx->status),
        ];
    }
}
