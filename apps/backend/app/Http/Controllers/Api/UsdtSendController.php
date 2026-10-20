<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\UsdtWithdrawal;
use App\Models\User;
use App\Services\UsdtSendService;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use App\Support\UsdtNetworks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;

/**
 * Sending USDT out to an address the customer gives: what it costs and allows, the send itself
 * (PIN first), and how each one is doing.
 */
class UsdtSendController extends Controller
{
    public function __construct(
        private readonly UsdtSendService $sends,
        private readonly WalletFlowService $wallets,
    ) {}

    public function show(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json($this->payload($user));
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'network' => ['required', 'string', 'max:20'],
            'address' => ['required', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);
        /** @var User $user */
        $user = $request->user();
        TransactionPin::verify($user, (string) $validated['pin']);

        try {
            $send = $this->sends->send($user, (string) $validated['network'], (string) $validated['address'], (float) $validated['amount']);
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage(), 'errors' => ['amount' => [$e->getMessage()]]], 422);
        }

        return response()->json([
            'send' => $this->sends->forApp($send),
            'balance' => $this->balance($user),
        ], 201);
    }

    public function status(Request $request, int $id): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $send = UsdtWithdrawal::query()->where('user_id', $user->id)->findOrFail($id);

        return response()->json(['send' => $this->sends->forApp($send)]);
    }

    /**
     * @return array<string, mixed>
     */
    private function payload(User $user): array
    {
        $extras = UsdtSendService::networkExtras();

        return [
            'available' => $this->sends->isAvailable(),
            'coin' => 'USDT',
            'balance' => $this->balance($user),
            'networks' => array_map(
                fn (array $network): array => $network + ['fee_extra' => $extras[$network['code']] ?? 0.0],
                UsdtNetworks::forApp('USDT'),
            ),
            'fee_fixed' => (float) config('services.usdt.send_fee_fixed', 2.0),
            'fee_percent' => (float) config('services.usdt.send_fee_percent', 0.5),
            'limits' => $this->sends->limits($user),
            'review_above' => (float) config('services.usdt.send_review_above', 1000),
            'sends' => UsdtWithdrawal::query()
                ->where('user_id', $user->id)
                ->latest('id')
                ->limit(20)
                ->get()
                ->map(fn (UsdtWithdrawal $send): array => $this->sends->forApp($send))
                ->all(),
        ];
    }

    private function balance(User $user): float
    {
        return $this->wallets->displayBalance($this->wallets->walletFor($user, 'USDT'), 'USDT');
    }
}
