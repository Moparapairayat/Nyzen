<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\PhysicalCardWaitlistEntry;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** The line for the physical card: whether you're in it, joining it, and leaving it. */
class PhysicalCardWaitlistController extends Controller
{
    public function show(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json($this->status($user));
    }

    public function join(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'city' => ['nullable', 'string', 'max:80'],
        ]);
        /** @var User $user */
        $user = $request->user();

        PhysicalCardWaitlistEntry::query()->firstOrCreate(
            ['user_id' => $user->id],
            [
                'city' => trim((string) ($validated['city'] ?? $user->city ?? '')) ?: null,
                'country_code' => strtoupper(substr(trim((string) $user->country_code), 0, 2)) ?: null,
            ],
        );

        return response()->json($this->status($user));
    }

    public function leave(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        PhysicalCardWaitlistEntry::query()->where('user_id', $user->id)->delete();

        return response()->json($this->status($user));
    }

    /** @return array<string, mixed> */
    private function status(User $user): array
    {
        $entry = PhysicalCardWaitlistEntry::query()->where('user_id', $user->id)->first();

        return [
            'joined' => $entry !== null,
            'position' => $entry?->position(),
            'city' => $entry?->city,
            'joined_at' => $entry?->created_at?->toIso8601String(),
            'total' => PhysicalCardWaitlistEntry::query()->count(),
        ];
    }
}
