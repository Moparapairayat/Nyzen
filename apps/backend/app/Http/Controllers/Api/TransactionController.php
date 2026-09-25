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
}
