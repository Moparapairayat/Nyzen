<?php

namespace App\Http\Controllers\Api\Concerns;

use App\Models\AirtimeTopup;
use App\Models\EducationFeePayment;
use App\Models\MfsTransfer;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Mobile wallet and education fee history and details, from their payment records.
 */
trait ListsServiceHistory
{
    private function historyByType(Request $request, string $type, string $key): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = $this->operationalQueryForType($request->user(), $type);

        if ($query !== null) {
            if (! empty($validated['status'])) {
                $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
            }
            $rows = $query->paginate($limit);

            return response()->json([
                $key => collect($rows->items())
                    ->map(fn ($row) => $this->serializeOperationalModuleRow($type, $row))
                    ->filter(fn ($item) => is_array($item))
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

    private function detailsByType(Request $request, string $type, string $id, string $key): JsonResponse
    {
        $query = $this->operationalQueryForType($request->user(), $type);
        if ($query !== null) {
            $record = $query
                ->where(function ($builder) use ($id): void {
                    $builder->where('id', $id)
                        ->orWhere('reference', urldecode($id))
                        ->orWhereHas('transaction', function ($transactionBuilder) use ($id): void {
                            $transactionBuilder->where('tx_ref', urldecode($id));
                        });
                })
                ->firstOrFail();

            $tx = $record->transaction;

            return response()->json([
                $key => $this->serializeOperationalModuleRow($type, $record) ?? ($tx instanceof Transaction ? $this->serializeTransaction($tx) : abort(404)),
            ]);
        }

        $tx = $request->user()->transactions()
            ->where('type', $type)
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)
                    ->orWhere('tx_ref', urldecode($id));
            })
            ->firstOrFail();

        return response()->json([
            $key => $this->serializeTransaction($tx),
        ]);
    }

    private function operationalQueryForType(User $user, string $type)
    {
        $modelClass = $this->operationalModelClassForType($type);
        if ($modelClass === null) {
            return null;
        }

        return $modelClass::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->latest('id');
    }

    private function operationalModelClassForType(string $type): ?string
    {
        return match ($type) {
            'airtime' => AirtimeTopup::class,
            'mfs' => MfsTransfer::class,
            'education_fee' => EducationFeePayment::class,
            default => null,
        };
    }

    private function serializeOperationalModuleRow(string $type, mixed $row): ?array
    {
        return match ($type) {
            'education_fee' => $row instanceof EducationFeePayment ? $this->serializeEducationFeePaymentRecord($row) : null,
            default => $row?->transaction instanceof Transaction ? $this->serializeTransaction($row->transaction) : null,
        };
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeEducationFeePaymentRecord(EducationFeePayment $row): array
    {
        $tx = $row->transaction;
        $base = $tx instanceof Transaction ? $this->serializeTransaction($tx) : [
            'id' => $row->id,
            'reference' => $row->reference,
            'trx' => $row->reference,
            'status' => $row->status,
            'status_text' => (string) Str::of((string) $row->status)->replace(['_', '-'], ' ')->title(),
            'created_at' => optional($row->created_at)?->toIso8601String(),
            'created_at_diff' => optional($row->created_at)?->diffForHumans(),
        ];
        $meta = is_array($row->meta) ? $row->meta : [];

        return array_merge($base, [
            'education_fee_id' => 'education-'.$row->id,
            'amount' => (float) $row->payout_amount,
            'wallet_debit_amount' => (float) $row->source_total_debit,
            'wallet_debit_currency' => $row->source_currency,
            'charge' => (float) $row->source_fee,
            'institution' => $row->institution_name,
            'institution_id' => $row->institution_id,
            'student_id' => $row->student_identifier,
            'student_name' => $row->student_name,
            'fee_type' => $row->fee_type,
            'source_currency' => $row->source_currency,
            'source_amount' => (float) $row->source_amount,
            'source_fee' => (float) $row->source_fee,
            'source_total_debit' => (float) $row->source_total_debit,
            'payout_currency' => $row->payout_currency,
            'payout_amount' => (float) $row->payout_amount,
            'recipient_gets' => (float) $row->payout_amount,
            'fx_rate' => isset($row->fx_rate_to_payout) ? (float) $row->fx_rate_to_payout : ($base['fx_rate'] ?? null),
            'fx_label' => $meta['fx_label'] ?? ($base['fx_label'] ?? null),
            'timeline' => $row->timeline ?? ($base['timeline'] ?? []),
            'settlement_eta' => $meta['settlement_eta'] ?? ($base['settlement_eta'] ?? null),
            'reference' => $row->reference,
            'trx' => $row->reference,
        ]);
    }
}
