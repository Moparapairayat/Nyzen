<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WalletController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
    ) {}

    public function show(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $walletSummary = $this->walletFlow->summarizeWallets(
            $request->user(),
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );

        return response()->json([
            'wallet' => $walletSummary['wallet'] ?? null,
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $walletSummary['active_currency'],
            'total_balance' => $walletSummary['total_balance'],
            'fx' => $walletSummary['fx'] ?? null,
        ]);
    }

    public function topUp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'description' => ['nullable', 'string', 'max:255'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $wallet = $this->walletFlow->walletFor(
            $request->user(),
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $amount = round((float) $validated['amount'], 2);
        $tx = $this->walletFlow->record(
            $request->user(),
            $wallet,
            'deposit',
            'credit',
            $amount,
            0,
            $amount,
            $validated['description'] ?? 'Wallet top-up',
            [],
            'completed',
        );

        return response()->json([
            'message' => 'Top-up successful',
            'transaction' => $tx,
            'wallet' => [
                'available_balance' => $this->walletFlow->displayBalance(
                    $wallet->fresh(),
                    isset($validated['currency']) ? (string) $validated['currency'] : null,
                ),
                'currency' => strtoupper((string) ($validated['currency'] ?? $wallet->currency)),
            ],
        ]);
    }

    public function withdraw(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['required', 'numeric', 'min:0.01'],
            'description' => ['nullable', 'string', 'max:255'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $wallet = $this->walletFlow->walletFor(
            $request->user(),
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $amount = round((float) $validated['amount'], 2);
        $tx = $this->walletFlow->record(
            $request->user(),
            $wallet,
            'withdraw',
            'debit',
            $amount,
            0,
            -$amount,
            $validated['description'] ?? 'Wallet withdraw',
            [],
            'completed',
        );

        return response()->json([
            'message' => 'Withdraw successful',
            'transaction' => $tx,
            'wallet' => [
                'available_balance' => $this->walletFlow->displayBalance(
                    $wallet->fresh(),
                    isset($validated['currency']) ? (string) $validated['currency'] : null,
                ),
                'currency' => strtoupper((string) ($validated['currency'] ?? $wallet->currency)),
            ],
        ]);
    }

    public function transactions(Request $request): JsonResponse
    {
        $items = Transaction::query()
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->paginate((int) $request->integer('per_page', 20));

        return response()->json($items);
    }
}
