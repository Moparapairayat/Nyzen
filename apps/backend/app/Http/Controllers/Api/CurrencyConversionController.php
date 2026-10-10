<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\FxQuote;
use App\Services\Fx\FxService;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Converting between a user's own currency balances: indicative rates, a
 * short-lived quote, and the conversion itself.
 */
class CurrencyConversionController extends Controller
{
    public function __construct(
        private readonly FxService $fx,
        private readonly WalletFlowService $wallets,
    ) {}

    public function rates(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'base' => ['nullable', 'string', 'between:3,4'],
        ]);
        $base = $this->wallets->resolveCurrency($request->user(), $validated['base'] ?? null);

        return response()->json([
            'base' => $base,
            'spread_percent' => (string) config('fx.spread_percent', '0.50'),
            'min_amounts' => config('fx.min_amounts', [
                'USD' => '0.10',
                'USDT' => '0.10',
                'GBP' => '0.10',
                'BDT' => '10.00',
            ]),
            'rates' => $this->fx->ratesFrom($base),
        ]);
    }

    public function quote(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'from_currency' => ['required', 'string', 'between:3,4'],
            'to_currency' => ['required', 'string', 'between:3,4'],
            'amount' => ['required', 'numeric', 'gt:0'],
        ]);

        $quote = $this->fx->quote(
            $request->user(),
            $validated['from_currency'],
            $validated['to_currency'],
            (string) $request->input('amount'),
        );

        return response()->json(['quote' => $this->present($quote)]);
    }

    public function convert(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'quote_id' => ['required', 'uuid'],
        ]);

        $quote = $this->fx->convert($request->user(), $validated['quote_id']);

        return response()->json([
            'conversion' => $this->present($quote),
            'wallet' => $this->wallets->summarizeWallets($request->user(), $quote->to_currency),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function present(FxQuote $quote): array
    {
        return [
            'id' => $quote->uuid,
            'status' => $quote->status,
            'from_currency' => $quote->from_currency,
            'to_currency' => $quote->to_currency,
            'sell' => $quote->sell(),
            'buy' => $quote->buy(),
            'fee' => $quote->spread(),
            'rate' => $quote->customer_rate,
            'mid_rate' => $quote->mid_rate,
            'spread_percent' => $quote->spread_percent,
            'expires_at' => $quote->expires_at->toIso8601String(),
            'expires_in' => max(0, (int) now()->diffInSeconds($quote->expires_at, false)),
            'converted_at' => $quote->converted_at?->toIso8601String(),
        ];
    }
}
