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
            'currency' => ['nullable', 'string', 'between:3,4'],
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

    public function transactions(Request $request): JsonResponse
    {
        $items = Transaction::query()
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->paginate((int) $request->integer('per_page', 20));

        return response()->json($items);
    }
}
