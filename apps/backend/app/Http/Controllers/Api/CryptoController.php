<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\CryptoService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CryptoController extends Controller
{
    public function __construct(
        private readonly CryptoService $crypto,
    ) {}

    public function overview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'fiat_currency' => ['nullable', 'string', 'size:3'],
        ]);

        return response()->json(
            $this->crypto->overview($request->user(), $validated['fiat_currency'] ?? null),
        );
    }

    public function asset(Request $request, string $symbol): JsonResponse
    {
        $validated = $request->validate([
            'fiat_currency' => ['nullable', 'string', 'size:3'],
        ]);

        return response()->json(
            $this->crypto->assetDetail($request->user(), $symbol, $validated['fiat_currency'] ?? null),
        );
    }

    public function receive(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'asset' => ['required', 'string', 'max:20'],
            'network' => ['nullable', 'string', 'max:40'],
        ]);

        return response()->json(
            $this->crypto->receiveAddress(
                $request->user(),
                (string) $validated['asset'],
                $validated['network'] ?? null,
            ),
        );
    }

    public function history(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'type' => ['nullable', 'string', 'max:40'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
        ]);

        return response()->json(
            $this->crypto->history(
                $request->user(),
                $validated['type'] ?? null,
                (int) ($validated['limit'] ?? 100),
            ),
        );
    }

    public function buyQuote(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'asset' => ['required', 'string', 'max:20'],
            'fiat_amount' => ['required', 'numeric', 'gt:0'],
            'fiat_currency' => ['nullable', 'string', 'size:3'],
            'payment_method' => ['nullable', 'string', 'max:40'],
        ]);

        return response()->json(
            $this->crypto->buyQuote(
                $request->user(),
                (string) $validated['asset'],
                (float) $validated['fiat_amount'],
                $validated['fiat_currency'] ?? null,
                (string) ($validated['payment_method'] ?? 'wallet'),
            ),
        );
    }

    public function buy(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'asset' => ['required', 'string', 'max:20'],
            'fiat_amount' => ['required', 'numeric', 'gt:0'],
            'fiat_currency' => ['nullable', 'string', 'size:3'],
            'payment_method' => ['nullable', 'string', 'max:40'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);

        return response()->json($this->crypto->buy($request->user(), $validated));
    }

    public function sellQuote(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'asset' => ['required', 'string', 'max:20'],
            'crypto_amount' => ['required', 'numeric', 'gt:0'],
            'fiat_currency' => ['nullable', 'string', 'size:3'],
            'destination' => ['nullable', 'string', 'max:40'],
        ]);

        return response()->json(
            $this->crypto->sellQuote(
                $request->user(),
                (string) $validated['asset'],
                (float) $validated['crypto_amount'],
                (string) ($validated['destination'] ?? 'wallet'),
                $validated['fiat_currency'] ?? null,
            ),
        );
    }

    public function sell(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'asset' => ['required', 'string', 'max:20'],
            'crypto_amount' => ['required', 'numeric', 'gt:0'],
            'fiat_currency' => ['nullable', 'string', 'size:3'],
            'destination' => ['nullable', 'string', 'max:40'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);

        return response()->json($this->crypto->sell($request->user(), $validated));
    }

    public function sendQuote(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'asset' => ['required', 'string', 'max:20'],
            'network' => ['required', 'string', 'max:40'],
            'crypto_amount' => ['required', 'numeric', 'gt:0'],
            'address' => ['required', 'string', 'max:255'],
            'fiat_currency' => ['nullable', 'string', 'size:3'],
        ]);

        return response()->json(
            $this->crypto->sendQuote(
                $request->user(),
                (string) $validated['asset'],
                (string) $validated['network'],
                (float) $validated['crypto_amount'],
                (string) $validated['address'],
                $validated['fiat_currency'] ?? null,
            ),
        );
    }

    public function send(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'asset' => ['required', 'string', 'max:20'],
            'network' => ['required', 'string', 'max:40'],
            'crypto_amount' => ['required', 'numeric', 'gt:0'],
            'address' => ['required', 'string', 'max:255'],
            'fiat_currency' => ['nullable', 'string', 'size:3'],
            'note' => ['nullable', 'string', 'max:255'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);

        return response()->json($this->crypto->send($request->user(), $validated));
    }
}
