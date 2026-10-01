<?php

namespace App\Http\Controllers\Api\AddMoney;

use App\Http\Controllers\Controller;
use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Services\UsdtDepositService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use RuntimeException;

/**
 * Adding money with USDT: the customer's own TRC20 address, what has arrived on it, and the
 * webhook Strowallet calls when something does.
 */
class UsdtDepositController extends Controller
{
    public function __construct(private readonly UsdtDepositService $deposits) {}

    public function show(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        try {
            $address = $this->deposits->addressFor($user);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }
        // The app asks every few seconds while the screen is open: look at Strowallet at most
        // every 15 seconds, so a deposit shows up without the customer doing anything.
        // Every address the customer has counts as on screen, so the schedule also watches an old
        // one they may have sent to from habit.
        UsdtDepositAddress::query()->where('user_id', $user->id)->update(['last_viewed_at' => now()]);
        if ($address->last_checked_at === null || $address->last_checked_at->lt(now()->subSeconds(15))) {
            $this->deposits->sync($address);
        }

        return response()->json($this->payload($address, $user));
    }

    /** "I've sent it": look for the deposit now instead of waiting for the webhook. */
    public function check(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $key = 'usdt-check:'.$user->id;
        if (RateLimiter::tooManyAttempts($key, 6)) {
            return response()->json(['message' => 'Give it a minute, then check again.'], 429);
        }
        RateLimiter::hit($key, 60);

        try {
            $address = $this->deposits->addressFor($user);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }
        $this->deposits->sync($address);
        $previous = $this->deposits->previousAddress($user);
        if ($previous instanceof UsdtDepositAddress) {
            $this->deposits->sync($previous);
        }

        return response()->json($this->payload($address, $user));
    }

    public function webhook(Request $request, string $token): JsonResponse
    {
        $address = $this->deposits->addressForToken($token);
        if ($address === null) {
            return response()->json(['message' => 'Unknown address.'], 404);
        }
        $this->deposits->handleWebhook($address, $request->all());

        return response()->json(['received' => true]);
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(UsdtDepositAddress $address, User $user): array
    {
        $previous = $this->deposits->previousAddress($user);
        $deposits = UsdtDeposit::query()
            ->where('user_id', $user->id)
            ->latest('id')
            ->limit(20)
            ->get()
            ->map(fn (UsdtDeposit $deposit): array => [
                'id' => $deposit->id,
                'amount' => (float) $deposit->amount,
                'credited_amount' => (float) $deposit->credited_amount,
                'status' => $deposit->status === UsdtDeposit::CREDITED ? 'credited' : ($deposit->status === UsdtDeposit::REJECTED ? 'rejected' : 'checking'),
                'tx_hash' => $deposit->tx_hash,
                'transaction_ref' => $deposit->transaction_ref,
                'created_at' => $deposit->created_at?->toIso8601String(),
            ])
            ->all();

        return [
            'address' => $address->address,
            'network' => $address->network,
            // The address shown before this one: still watched, so money sent there arrives too.
            'previous_address' => $previous instanceof UsdtDepositAddress ? [
                'address' => $previous->address,
                'changed_at' => $previous->retired_at?->toIso8601String(),
            ] : null,
            'asset' => 'USDT',
            'credits_currency' => 'USDT',
            'min_deposit' => (float) config('services.strowallet.usdt.min_deposit', 5),
            'review_above' => (float) config('services.strowallet.usdt.review_above', 2000),
            'fee_percent' => (float) config('services.strowallet.usdt.fee_percent', 1.5),
            'fee_fixed' => (float) config('services.strowallet.usdt.fee_fixed', 0.2),
            'deposits' => $deposits,
        ];
    }
}
