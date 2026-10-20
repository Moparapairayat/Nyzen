<?php

namespace App\Http\Controllers\Api\AddMoney;

use App\Http\Controllers\Controller;
use App\Models\UsdtDeposit;
use App\Models\UsdtDepositAddress;
use App\Models\User;
use App\Services\UsdtDepositService;
use App\Support\UsdtNetworks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use RuntimeException;

/**
 * Adding money with USDT: the customer's own address on the network they pick, and what has
 * arrived on any of them. ZiiroPay's
 * webhook for it comes in with the card one (VirtualCardController::providerWebhook).
 */
class UsdtDepositController extends Controller
{
    public function __construct(private readonly UsdtDepositService $deposits) {}

    public function show(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        try {
            $address = $this->deposits->addressFor($user, $this->network($request));
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }
        // The app asks every few seconds while the screen is open: look at ZiiroPay at most every
        // 15 seconds, so a deposit shows up without the customer doing anything.
        $address->forceFill(['last_viewed_at' => now()])->save();
        if ($address->last_checked_at === null || $address->last_checked_at->lt(now()->subSeconds(15))) {
            $this->deposits->sync($address);
        }

        return response()->json($this->payload($address, $user));
    }

    /** Which balance USDT arriving from now on is added to: USDT, or USD one to one. */
    public function creditCurrency(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'currency' => ['required', 'string', 'in:USDT,USD,usdt,usd'],
        ]);
        /** @var User $user */
        $user = $request->user();
        try {
            $address = $this->deposits->addressFor($user, $this->network($request));
            $this->deposits->setCreditCurrency($user, (string) $validated['currency']);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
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
            $address = $this->deposits->addressFor($user, $this->network($request));
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 503);
        }
        $this->deposits->sync($address);

        return response()->json($this->payload($address, $user));
    }

    /** The network asked for (?network=BEP20), or TRON. */
    private function network(Request $request): string
    {
        $network = strtoupper(trim((string) $request->input('network', UsdtNetworks::DEFAULT)));

        return $network !== '' ? $network : UsdtNetworks::DEFAULT;
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(UsdtDepositAddress $address, User $user): array
    {
        $deposits = UsdtDeposit::query()
            ->where('user_id', $user->id)
            ->with('depositAddress:id,network')
            ->latest('id')
            ->limit(20)
            ->get()
            ->map(fn (UsdtDeposit $deposit): array => [
                'id' => $deposit->id,
                'amount' => (float) $deposit->amount,
                'credited_amount' => (float) $deposit->credited_amount,
                'credited_currency' => $deposit->credited_currency,
                'status' => $deposit->status === UsdtDeposit::CREDITED ? 'credited' : ($deposit->status === UsdtDeposit::REJECTED ? 'rejected' : 'checking'),
                'tx_hash' => $deposit->tx_hash,
                'network' => $deposit->depositAddress->network ?? UsdtNetworks::DEFAULT,
                'transaction_ref' => $deposit->transaction_ref,
                'created_at' => $deposit->created_at?->toIso8601String(),
            ])
            ->all();

        return [
            'address' => $address->address,
            'network' => $address->network,
            'network_label' => UsdtNetworks::label($address->network),
            // Every network USDT can be sent on, in the order the app shows them, and the
            // customer's address on each one already made.
            'networks' => UsdtNetworks::forApp(),
            'addresses' => (object) $this->deposits->readyAddresses($user),
            'asset' => 'USDT',
            'credits_currency' => 'USDT',
            'min_deposit' => (float) config('services.usdt.min_deposit', 5),
            'review_above' => (float) config('services.usdt.review_above', 2000),
            'fee_percent' => (float) config('services.usdt.fee_percent', 1.5),
            'fee_fixed' => (float) config('services.usdt.fee_fixed', 0.2),
            // The balance what arrives is added to: USDT, or USD one to one.
            'credit_currency' => $this->deposits->creditCurrencyFor($user),
            'deposits' => $deposits,
        ];
    }
}
