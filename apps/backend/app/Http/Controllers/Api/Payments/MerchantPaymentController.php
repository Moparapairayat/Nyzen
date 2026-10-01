<?php

namespace App\Http\Controllers\Api\Payments;

use App\Http\Controllers\Api\Concerns\ListsPaymentHistory;
use App\Http\Controllers\Api\Concerns\PresentsTransactions;
use App\Http\Controllers\Controller;
use App\Models\BenefitCoupon;
use App\Models\User;
use App\Services\BenefitCouponService;
use App\Services\Ledger\LedgerService;
use App\Services\Ledger\Leg;
use App\Services\TransferRiskService;
use App\Services\WalletFlowService;
use App\Support\Money\Money;
use App\Support\TransactionPin;
use App\Support\WalletRecipient;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Paying someone on NyZen from the wallet (a shop, a person), and the history of those payments.
 * The money leaves one wallet and arrives in the other, both or neither.
 */
class MerchantPaymentController extends Controller
{
    use ListsPaymentHistory;
    use PresentsTransactions;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly BenefitCouponService $benefitCoupons,
        private readonly TransferRiskService $transferRisk,
    ) {}

    public function paymentCreate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            // Who is paid: a NyZen account (wallet ID, email, @username or phone). Older apps sent
            // only `merchant`, which is looked up the same way.
            'recipient' => ['nullable', 'string', 'max:190'],
            'merchant' => ['required_without:recipient', 'nullable', 'string', 'max:140'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'reference' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:200'],
            'coupon_id' => ['nullable'],
            'coupon_code' => ['nullable', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $user = $request->user();
        // A payment always lands in someone's wallet: a name that isn't an account is refused,
        // never charged into thin air.
        $payee = WalletRecipient::find((string) ($validated['recipient'] ?? $validated['merchant'] ?? ''));
        if (! $payee instanceof User) {
            throw ValidationException::withMessages([
                'recipient' => ['We couldn’t find that NyZen account. Check the name, @username or number.'],
            ]);
        }
        if ($payee->id === $user->id) {
            throw ValidationException::withMessages([
                'recipient' => ['You can’t pay yourself.'],
            ]);
        }

        TransactionPin::verify($user, (string) $validated['pin']);
        $currency = $this->walletFlow->resolveCurrency(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $currency);

        $amount = round((float) $validated['amount'], 2);
        $risk = $this->transferRisk->evaluate($user, $payee, $amount, $currency);
        if ($risk['blocked']) {
            return response()->json([
                'status' => 'error',
                'reason_code' => (string) ($risk['reason_code'] ?? 'PAYMENT_BLOCKED'),
                'message' => (string) ($risk['message'] ?? 'This payment cannot be processed right now.'),
                'safety' => $risk,
            ], 422);
        }

        $discount = 0.0;
        $couponPayload = null;
        $couponModel = null;

        if (! empty($validated['coupon_id']) || ! empty($validated['coupon_code'])) {
            $resolvedCoupon = $this->benefitCoupons->resolveCouponForPayment(
                $user,
                $validated['coupon_id'] ?? null,
                $validated['coupon_code'] ?? null,
                $amount,
                (string) ($wallet->requested_currency ?? $wallet->currency),
            );
            $couponModel = $resolvedCoupon['coupon'];
            $couponPayload = $resolvedCoupon['payload'];
            $discount = round((float) ($resolvedCoupon['discount_amount'] ?? 0), 2);
            $couponPayload['original_amount'] = $amount;
        }

        // The payer is charged after the coupon; the payee gets the full amount, NyZen covering
        // the difference from its rewards budget.
        $net = round(max($amount - $discount, 0), 2);
        $payeeCurrency = $this->walletFlow->resolveCurrency($payee);
        $payeeGets = round($this->walletFlow->convertAmount($amount, $currency, $payeeCurrency), 2);
        $payeeName = trim((string) $payee->name) !== '' ? (string) $payee->name : (string) $payee->username;

        $tx = DB::transaction(function () use ($user, $wallet, $payee, $payeeName, $amount, $net, $discount, $currency, $payeeCurrency, $payeeGets, $validated, $couponModel, $couponPayload) {
            $paid = $this->walletFlow->record(
                $user,
                $wallet,
                'make_payment',
                'debit',
                $amount,
                0,
                -$net,
                $validated['note'] ?? 'Payment',
                [
                    'merchant' => $payeeName,
                    'reference' => $validated['reference'] ?? null,
                    'coupon_id' => $couponModel?->id,
                    'coupon_code' => $couponPayload['coupon_code'] ?? null,
                    'coupon_discount' => $couponPayload['coupon_discount'] ?? null,
                    'original_amount' => $amount,
                    'counterparty' => [
                        'id' => $payee->id,
                        'type' => 'USER',
                        'name' => $payeeName,
                        'username' => $payee->username,
                    ],
                ],
            );

            $ledger = app(LedgerService::class);
            if ($discount > 0) {
                $covered = Money::of(number_format($discount, 2, '.', ''), $currency);
                $ledger->post(
                    'payment_coupon',
                    [
                        Leg::debit($ledger->system(LedgerService::PURPOSE_REWARDS_EXPENSE, $covered->currency()), $covered),
                        Leg::credit($ledger->system(LedgerService::PURPOSE_P2P_TRANSIT, $covered->currency()), $covered),
                    ],
                    $user,
                    'payment-coupon:'.$paid->tx_ref,
                    'Coupon covered by NyZen',
                    ['transaction' => $paid->tx_ref],
                );
            }

            // Paid in one currency, received in another: the FX position takes the one and gives
            // the other, so each currency's transit account still nets to zero.
            if (strtoupper($currency) !== strtoupper($payeeCurrency)) {
                $sent = Money::of(number_format($amount, 2, '.', ''), $currency);
                $received = Money::of(number_format($payeeGets, 2, '.', ''), $payeeCurrency);
                $ledger->post(
                    'payment_fx',
                    [
                        Leg::debit($ledger->system(LedgerService::PURPOSE_P2P_TRANSIT, $sent->currency()), $sent),
                        Leg::credit($ledger->system(LedgerService::PURPOSE_FX_POSITION, $sent->currency()), $sent),
                        Leg::debit($ledger->system(LedgerService::PURPOSE_FX_POSITION, $received->currency()), $received),
                        Leg::credit($ledger->system(LedgerService::PURPOSE_P2P_TRANSIT, $received->currency()), $received),
                    ],
                    $user,
                    'payment-fx:'.$paid->tx_ref,
                    "Payment converted from {$sent->currency()} to {$received->currency()}",
                    ['transaction' => $paid->tx_ref],
                );
            }

            $this->walletFlow->record(
                $payee,
                $this->walletFlow->walletFor($payee, $payeeCurrency),
                'make_payment_received',
                'credit',
                $payeeGets,
                0,
                $payeeGets,
                'Payment received',
                [
                    'reference' => $validated['reference'] ?? null,
                    'payment_transaction' => $paid->tx_ref,
                    'counterparty' => [
                        'id' => $user->id,
                        'type' => 'USER',
                        'name' => $user->name,
                        'username' => $user->username,
                    ],
                ],
            );

            return $paid;
        });

        if ($couponModel instanceof BenefitCoupon && is_array($couponPayload)) {
            $this->benefitCoupons->markRedeemed(
                $user,
                $couponModel,
                (string) $tx->tx_ref,
                $discount,
                [
                    'merchant' => $payeeName,
                    'currency' => (string) ($wallet->requested_currency ?? $wallet->currency),
                ],
            );
        }

        return response()->json([
            'wallet' => [
                'payment' => [
                    'payment_id' => 'payment-'.$tx->id,
                    'amount' => $amount,
                    'discount_amount' => $discount,
                    'fee' => 0,
                    'net_amount' => $net,
                    'status' => 'COMPLETED',
                    'created_at' => optional($tx->created_at)?->toIso8601String(),
                    'merchant' => $payeeName,
                    'reference' => $validated['reference'] ?? null,
                    'note' => $validated['note'] ?? null,
                    'coupon' => $couponPayload,
                ],
                'transaction' => $this->serializeTransaction($tx),
                'new_balance' => (float) $wallet->fresh()->balance,
            ],
            'receipt' => [
                'verification_hash' => hash('sha256', $tx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    public function paymentHistory(Request $request): JsonResponse
    {
        return $this->historyByType($request, 'make_payment', 'make_payments');
    }
}
