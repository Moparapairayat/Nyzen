<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Transaction;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TransactionController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $items = Transaction::query()
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->paginate((int) $request->integer('per_page', 20));

        return response()->json($items);
    }

    public function show(Request $request, Transaction $transaction): JsonResponse
    {
        if ($transaction->user_id !== $request->user()->id) {
            return response()->json([
                'message' => 'Transaction not found',
            ], 404);
        }

        return response()->json([
            'transaction' => $transaction,
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'type' => ['required', 'string', 'max:50'],
            'direction' => ['required', 'in:credit,debit'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'fee' => ['nullable', 'numeric', 'min:0'],
            'description' => ['nullable', 'string', 'max:255'],
            'status' => ['nullable', 'string', 'max:40'],
            'meta' => ['nullable', 'array'],
            'apply_to_wallet' => ['nullable', 'boolean'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $wallet = $this->walletFlow->walletFor(
            $request->user(),
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );

        $amount = (float) $validated['amount'];
        $fee = (float) ($validated['fee'] ?? 0);
        $netAmount = max($amount - $fee, 0);
        $applyToWallet = (bool) ($validated['apply_to_wallet'] ?? false);

        $transaction = $applyToWallet
            ? $this->walletFlow->record(
                $request->user(),
                $wallet,
                (string) $validated['type'],
                (string) $validated['direction'],
                $amount,
                $fee,
                $validated['direction'] === 'credit' ? $netAmount : -$netAmount,
                $validated['description'] ?? null,
                is_array($validated['meta'] ?? null) ? $validated['meta'] : [],
                (string) ($validated['status'] ?? 'pending'),
            )
            : Transaction::create([
                'user_id' => $request->user()->id,
                'wallet_id' => $wallet->id,
                'tx_ref' => $this->walletFlow->makeRef('TXN'),
                'type' => $validated['type'],
                'direction' => $validated['direction'],
                'amount' => $amount,
                'fee' => $fee,
                'net_amount' => $netAmount,
                'currency' => strtoupper((string) ($validated['currency'] ?? $wallet->currency)),
                'status' => $validated['status'] ?? 'pending',
                'description' => $validated['description'] ?? null,
                'meta' => $validated['meta'] ?? null,
            ]);

        return response()->json([
            'message' => 'Transaction created',
            'transaction' => $transaction,
            'wallet' => [
                'available_balance' => $this->walletFlow->displayBalance(
                    $wallet->fresh(),
                    isset($validated['currency']) ? (string) $validated['currency'] : null,
                ),
                'currency' => strtoupper((string) ($validated['currency'] ?? $wallet->currency)),
            ],
        ], 201);
    }
}
