<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\SavingsService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SavingsController extends Controller
{
    public function __construct(
        private readonly SavingsService $savings,
    ) {}

    public function create(Request $request): JsonResponse
    {
        return response()->json($this->savings->dashboard($request->user()));
    }

    public function preview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'partner_id' => ['nullable', 'string', 'max:120'],
            'partner_code' => ['nullable', 'string', 'max:120'],
            'partner_name' => ['nullable', 'string', 'max:180'],
            'plan_name' => ['nullable', 'string', 'max:180'],
            'monthly_amount_bdt' => ['required', 'numeric', 'min:1'],
            'tenure_months' => ['required', 'integer', 'min:1', 'max:120'],
            'currency' => ['nullable', 'string', 'size:3'],
            'auto_pay' => ['nullable', 'boolean'],
        ]);

        return response()->json($this->savings->preview(
            $request->user(),
            $validated,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        ));
    }

    public function calculate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'partner_id' => ['nullable', 'string', 'max:120'],
            'partner_code' => ['nullable', 'string', 'max:120'],
            'partner_name' => ['nullable', 'string', 'max:180'],
            'plan_name' => ['nullable', 'string', 'max:180'],
            'monthly_amount_bdt' => ['required', 'numeric', 'min:1'],
            'tenure_months' => ['required', 'integer', 'min:1', 'max:120'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        return response()->json($this->savings->calculate(
            $request->user(),
            $validated,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        ));
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'partner_id' => ['nullable', 'string', 'max:120'],
            'partner_code' => ['nullable', 'string', 'max:120'],
            'partner_name' => ['nullable', 'string', 'max:180'],
            'plan_name' => ['nullable', 'string', 'max:180'],
            'monthly_amount_bdt' => ['required', 'numeric', 'min:1'],
            'tenure_months' => ['required', 'integer', 'min:1', 'max:120'],
            'currency' => ['nullable', 'string', 'size:3'],
            'auto_pay' => ['nullable', 'boolean'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return response()->json($this->savings->create($request->user(), $validated));
    }

    public function duePreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reference' => ['required', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        return response()->json($this->savings->duePreview(
            $request->user(),
            (string) $validated['reference'],
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        ));
    }

    public function payDue(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'reference' => ['required', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return response()->json($this->savings->payDue($request->user(), $validated));
    }

    public function history(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
            'status' => ['nullable', 'string', 'max:40'],
        ]);

        return response()->json($this->savings->history(
            $request->user(),
            isset($validated['status']) ? (string) $validated['status'] : null,
            (int) ($validated['limit'] ?? 50),
        ));
    }

    public function details(Request $request, string $id): JsonResponse
    {
        return response()->json($this->savings->details($request->user(), $id));
    }
}
