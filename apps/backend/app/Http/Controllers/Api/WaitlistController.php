<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\WaitlistEntry;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * The launch waitlist behind the landing page: join with an email, see your place in line,
 * and share a referral link that moves you up for every friend who joins with it.
 */
class WaitlistController extends Controller
{
    public function join(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'email' => ['required', 'email:rfc', 'max:190'],
            'name' => ['nullable', 'string', 'max:120'],
            'ref' => ['nullable', 'string', 'max:16'],
            'source' => ['nullable', 'string', 'max:40'],
        ]);

        $email = Str::lower(trim($validated['email']));
        $name = trim(strip_tags((string) ($validated['name'] ?? '')));

        // Joining twice keeps the first place in line; it never creates a second entry.
        $existing = WaitlistEntry::query()->where('email', $email)->first();
        if ($existing) {
            if ($name !== '' && ! $existing->name) {
                $existing->update(['name' => $name]);
            }

            return response()->json($this->present($existing) + ['already_joined' => true]);
        }

        $entry = DB::transaction(function () use ($validated, $email, $name, $request): WaitlistEntry {
            $referrer = null;
            $ref = strtoupper(trim((string) ($validated['ref'] ?? '')));
            if ($ref !== '') {
                $referrer = WaitlistEntry::query()->where('referral_code', $ref)->lockForUpdate()->first();
            }

            $entry = WaitlistEntry::create([
                'email' => $email,
                'name' => $name === '' ? null : $name,
                'referral_code' => $this->newCode(),
                'referred_by' => $referrer?->referral_code,
                'source' => $validated['source'] ?? null,
                'ip' => $request->ip(),
            ]);

            $referrer?->increment('referrals_count');

            return $entry;
        });

        Cache::forget('waitlist.stats');

        return response()->json($this->present($entry) + ['already_joined' => false], 201);
    }

    public function show(string $code): JsonResponse
    {
        $entry = WaitlistEntry::query()->where('referral_code', strtoupper($code))->firstOrFail();

        return response()->json($this->present($entry));
    }

    /** How the line looks right now, for the live counter on the landing page. */
    public function stats(): JsonResponse
    {
        $stats = Cache::remember('waitlist.stats', 60, function (): array {
            $total = WaitlistEntry::query()->count();

            return [
                'total' => $total,
                'today' => WaitlistEntry::query()->where('created_at', '>=', now()->startOfDay())->count(),
                'founding_spots' => WaitlistEntry::FOUNDING_SPOTS,
                'founding_left' => max(0, WaitlistEntry::FOUNDING_SPOTS - $total),
                // Initials only, so the faces in the line never identify anyone.
                'recent' => WaitlistEntry::query()
                    ->latest('id')
                    ->limit(5)
                    ->get(['name', 'email'])
                    ->map(fn (WaitlistEntry $entry) => Str::upper(mb_substr($entry->firstName() ?? $entry->email, 0, 1)))
                    ->values()
                    ->all(),
            ];
        });

        return response()->json($stats);
    }

    /**
     * @return array<string, mixed>
     */
    private function present(WaitlistEntry $entry): array
    {
        $joinedAs = $entry->joinedAs();

        return [
            'first_name' => $entry->firstName(),
            'position' => $entry->position($joinedAs),
            'joined_as' => $joinedAs,
            'founding' => $joinedAs <= WaitlistEntry::FOUNDING_SPOTS,
            'total' => WaitlistEntry::query()->count(),
            'referral_code' => $entry->referral_code,
            'referrals' => (int) $entry->referrals_count,
            'places_per_referral' => WaitlistEntry::PLACES_PER_REFERRAL,
        ];
    }

    private function newCode(): string
    {
        do {
            // No look-alike characters, so a code read aloud or retyped still works.
            $code = collect(range(1, 7))
                ->map(fn () => '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'[random_int(0, 31)])
                ->implode('');
        } while (WaitlistEntry::query()->where('referral_code', $code)->exists());

        return $code;
    }
}
