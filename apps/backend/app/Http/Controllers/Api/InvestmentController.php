<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\InvestmentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class InvestmentController extends Controller
{
    public function __construct(
        private readonly InvestmentService $investments,
    ) {}

    public function plan(Request $request): JsonResponse
    {
        return response()->json($this->investments->dashboard($request->user()));
    }

    public function overview(Request $request): JsonResponse
    {
        return response()->json($this->investments->overview($request->user()));
    }

    public function preview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'product_id' => ['required', 'string', 'max:80'],
            'principal_bdt' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'size:3'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return response()->json($this->investments->preview(
            $request->user(),
            $validated,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        ));
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'product_id' => ['required', 'string', 'max:80'],
            'principal_bdt' => ['required', 'numeric', 'min:1'],
            'currency' => ['nullable', 'string', 'size:3'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return response()->json($this->investments->create($request->user(), $validated));
    }

    public function redeemPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reference' => ['required', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        return response()->json($this->investments->redeemPreview(
            $request->user(),
            (string) $validated['reference'],
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        ));
    }

    public function cancelPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reference' => ['required', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        return response()->json($this->investments->cancelPreview(
            $request->user(),
            (string) $validated['reference'],
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        ));
    }

    public function redeem(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reference' => ['required', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return response()->json($this->investments->redeem($request->user(), $validated));
    }

    public function cancel(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reference' => ['required', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return response()->json($this->investments->cancel($request->user(), $validated));
    }

    public function show(Request $request, string $id): JsonResponse
    {
        return response()->json($this->investments->details($request->user(), $id));
    }

    public function details(Request $request, string $id): JsonResponse
    {
        return response()->json($this->investments->details($request->user(), $id));
    }

    public function history(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        return response()->json($this->investments->history(
            $request->user(),
            null,
            (int) ($validated['limit'] ?? 50),
        ));
    }
}
