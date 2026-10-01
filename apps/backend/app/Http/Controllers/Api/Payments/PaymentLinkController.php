<?php

namespace App\Http\Controllers\Api\Payments;

use App\Http\Controllers\Controller;
use App\Models\PaymentLink;
use App\Models\PaymentLinkPayment;
use App\Models\Transaction;
use App\Models\User;
use App\Services\TransferRiskService;
use App\Services\UserNotificationService;
use App\Services\WalletCurrencyService;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Payment links: a person makes a link, shares it, and anyone with NyZen pays it from their
 * wallet. The money moves wallet to wallet like a transfer, in the link's currency.
 */
class PaymentLinkController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly WalletCurrencyService $currencies,
        private readonly TransferRiskService $transferRisk,
        private readonly UserNotificationService $notifications,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $links = PaymentLink::query()
            ->where('user_id', $request->user()->id)
            ->withCount('payments')
            ->withSum('payments', 'amount')
            ->latest('id')
            ->limit(200)
            ->get();

        return response()->json([
            'payment_links' => $links->map(fn (PaymentLink $link) => $this->present($link))->values(),
        ]);
    }

    public function show(Request $request, string $id): JsonResponse
    {
        $link = $this->ownLink($request, $id);

        return response()->json([
            'payment_link' => $this->present($link, withPayments: true),
        ]);
    }

    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:0.01', 'max:1000000'],
            'currency' => ['required', 'string', 'between:3,4'],
            'note' => ['required', 'string', 'min:1', 'max:140'],
            'reusable' => ['required', 'boolean'],
            'expires_in_days' => ['nullable', 'integer', 'in:1,7,30'],
        ]);

        $currency = strtoupper((string) $validated['currency']);
        if (! $this->currencies->isSupportedWalletCurrency($currency)) {
            throw ValidationException::withMessages(['currency' => ['This currency cannot be paid by link.']]);
        }

        $link = PaymentLink::query()->create([
            'user_id' => $request->user()->id,
            'slug' => $this->newSlug(),
            'amount' => isset($validated['amount']) ? round((float) $validated['amount'], 2) : null,
            'currency' => $currency,
            'note' => trim((string) $validated['note']),
            'reusable' => (bool) $validated['reusable'],
            'status' => PaymentLink::STATUS_ACTIVE,
            'expires_at' => isset($validated['expires_in_days']) ? now()->addDays((int) $validated['expires_in_days']) : null,
        ]);

        return response()->json([
            'payment_link' => $this->present($link->loadCount('payments')->loadSum('payments', 'amount'), withPayments: true),
        ], 201);
    }

    public function deactivate(Request $request, string $id): JsonResponse
    {
        $link = $this->ownLink($request, $id);
        if ($link->status === PaymentLink::STATUS_ACTIVE) {
            $link->update(['status' => PaymentLink::STATUS_INACTIVE, 'deactivated_at' => now()]);
        }

        return response()->json([
            'payment_link' => $this->present($link->fresh()->loadCount('payments')->loadSum('payments', 'amount'), withPayments: true),
        ]);
    }

    /** What a link asks for, as the person about to pay it sees it. */
    public function view(Request $request, string $slug): JsonResponse
    {
        $link = PaymentLink::query()->with('user')->where('slug', $slug)->firstOrFail();
        $owner = $link->user;
        $isOwner = $owner instanceof User && $owner->id === $request->user()->id;

        return response()->json([
            'payment_link' => array_merge($this->present($link), [
                'payee' => [
                    'name' => $owner instanceof User ? (string) $owner->name : 'NyZen user',
                    'username' => $owner?->username,
                ],
                'is_owner' => $isOwner,
            ]),
        ]);
    }

    public function pay(Request $request, string $slug): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:0.01', 'max:1000000'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
        ]);

        /** @var User $payer */
        $payer = $request->user();
        TransactionPin::verify($payer, (string) $validated['pin']);

        // The link is locked while it is paid, so a one-time link is paid once however many
        // people press pay together.
        [$link, $payment, $payerTx] = DB::transaction(function () use ($slug, $payer, $validated): array {
            $link = PaymentLink::query()->where('slug', $slug)->lockForUpdate()->firstOrFail();
            $owner = User::query()->find($link->user_id);

            if (! $owner instanceof User) {
                throw ValidationException::withMessages(['link' => ['This link can no longer be paid.']]);
            }
            if ($owner->id === $payer->id) {
                throw ValidationException::withMessages(['link' => ['This is your own link.']]);
            }
            if ($link->currentStatus() !== PaymentLink::STATUS_ACTIVE) {
                throw ValidationException::withMessages(['link' => ['This link is no longer taking payments.']]);
            }

            // A fixed link is paid its amount, whatever the app sends.
            $amount = $link->amount !== null ? (float) $link->amount : round((float) ($validated['amount'] ?? 0), 2);
            if ($amount <= 0) {
                throw ValidationException::withMessages(['amount' => ['Enter how much to pay.']]);
            }

            $risk = $this->transferRisk->evaluate($payer, $owner, $amount, $link->currency);
            if ($risk['blocked']) {
                throw ValidationException::withMessages([
                    'amount' => [(string) ($risk['message'] ?? 'This payment cannot be made right now.')],
                ]);
            }

            $counterpartyOf = fn (User $user): array => [
                'id' => $user->id,
                'name' => $user->name,
                'username' => $user->username,
                'type' => 'USER',
            ];
            $meta = ['payment_link' => $link->slug, 'note' => $link->note];

            $payerTx = $this->walletFlow->record(
                $payer,
                $this->walletFlow->walletFor($payer, $link->currency),
                'payment_link_paid',
                'debit',
                $amount,
                0,
                -$amount,
                'Paid link: '.$link->note,
                $meta + ['counterparty' => $counterpartyOf($owner)],
            );
            $receiverTx = $this->walletFlow->record(
                $owner,
                $this->walletFlow->walletFor($owner, $link->currency),
                'payment_link_received',
                'credit',
                $amount,
                0,
                $amount,
                'Payment link: '.$link->note,
                $meta + ['counterparty' => $counterpartyOf($payer)],
            );

            $payment = PaymentLinkPayment::query()->create([
                'payment_link_id' => $link->id,
                'payer_user_id' => $payer->id,
                'payer_name' => (string) $payer->name,
                'amount' => $amount,
                'currency' => $link->currency,
                'payer_transaction_id' => $payerTx->id,
                'receiver_transaction_id' => $receiverTx->id,
                'channel' => 'app',
            ]);

            if (! $link->reusable) {
                $link->update(['status' => PaymentLink::STATUS_PAID]);
            }

            return [$link, $payment, $payerTx];
        });

        $owner = User::query()->find($link->user_id);
        if ($owner instanceof User) {
            $this->notifications->notify(
                $owner,
                'You got paid',
                sprintf('%s paid %.2f %s through your link "%s".', $payer->name, (float) $payment->amount, $link->currency, $link->note),
                ['category' => 'transactions', 'type' => 'payment_link_received', 'reference' => $payment->receiver_transaction_id],
                ['category' => 'transactions', 'type' => 'payment_link_received'],
            );
        }

        /** @var Transaction $payerTx */
        $wallet = $this->walletFlow->walletFor($payer, $link->currency);

        return response()->json([
            'reference' => $payerTx->tx_ref,
            'transaction' => [
                'reference' => $payerTx->tx_ref,
                'amount' => (float) $payerTx->amount,
                'currency' => (string) $payerTx->currency,
                'status' => strtoupper((string) $payerTx->status),
            ],
            'new_balance' => (float) $this->walletFlow->displayBalance($wallet, $link->currency),
        ]);
    }

    private function ownLink(Request $request, string $id): PaymentLink
    {
        return PaymentLink::query()
            ->where('user_id', $request->user()->id)
            ->where(fn ($query) => $query->where('slug', $id)->orWhere('id', ctype_digit($id) ? (int) $id : 0))
            ->withCount('payments')
            ->withSum('payments', 'amount')
            ->firstOrFail();
    }

    /** Short, unguessable, and easy to read out: no 0/O or 1/l. */
    private function newSlug(): string
    {
        do {
            $slug = collect(range(1, 10))
                ->map(fn () => 'abcdefghjkmnpqrstuvwxyz23456789'[random_int(0, 30)])
                ->implode('');
        } while (PaymentLink::query()->where('slug', $slug)->exists());

        return $slug;
    }

    /**
     * @return array<string, mixed>
     */
    private function present(PaymentLink $link, bool $withPayments = false): array
    {
        $base = rtrim((string) config('services.payment_links.base_url', 'https://nyzen.one/pay'), '/');
        $data = [
            'id' => (string) $link->id,
            'slug' => $link->slug,
            'url' => $base.'/'.$link->slug,
            'amount' => $link->amount !== null ? (float) $link->amount : null,
            'currency' => $link->currency,
            'note' => $link->note,
            'reusable' => (bool) $link->reusable,
            'status' => $link->currentStatus(),
            'expires_at' => $link->expires_at?->toIso8601String(),
            'created_at' => $link->created_at?->toIso8601String(),
            'collected' => round((float) ($link->getAttribute('payments_sum_amount') ?? 0), 2),
            'payments_count' => (int) ($link->getAttribute('payments_count') ?? 0),
        ];

        if ($withPayments) {
            $data['payments'] = $link->payments()
                ->with('receiverTransaction:id,tx_ref')
                ->latest('id')
                ->limit(100)
                ->get()
                ->map(fn (PaymentLinkPayment $payment): array => [
                    // The owner's own side, so the row opens their receipt.
                    'reference' => $payment->receiverTransaction?->tx_ref,
                    'payer_name' => $payment->payer_name,
                    'amount' => (float) $payment->amount,
                    'created_at' => $payment->created_at?->toIso8601String(),
                    'channel' => $payment->channel,
                ])
                ->values()
                ->all();
        }

        return $data;
    }
}
