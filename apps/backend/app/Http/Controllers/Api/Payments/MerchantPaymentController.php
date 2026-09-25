<?php

namespace App\Http\Controllers\Api\Payments;

use App\Http\Controllers\Api\Concerns\ListsPaymentHistory;
use App\Http\Controllers\Api\Concerns\PresentsTransactions;
use App\Http\Controllers\Controller;
use App\Services\BenefitCouponService;
use App\Services\WalletFlowService;
use App\Support\TransactionPin;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Paying a merchant from the wallet, and the history of those payments.
 */
class MerchantPaymentController extends Controller
{
    use ListsPaymentHistory;
    use PresentsTransactions;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly BenefitCouponService $benefitCoupons,
    ) {}

    public function paymentCreate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'merchant' => ['required', 'string', 'max:140'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'reference' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:200'],
            'coupon_id' => ['nullable'],
            'coupon_code' => ['nullable', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $user = $request->user();
        TransactionPin::verify($user, (string) $validated['pin']);
        $wallet = $this->walletFlow->walletFor(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );

        $amount = round((float) $validated['amount'], 2);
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

        $net = max($amount - $discount, 0);
        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'make_payment',
            'debit',
            $amount,
            0,
            -$net,
            $validated['note'] ?? 'Payment',
            [
                'merchant' => $validated['merchant'],
                'reference' => $validated['reference'] ?? null,
                'coupon_id' => $couponModel?->id,
                'coupon_code' => $couponPayload['coupon_code'] ?? null,
                'coupon_discount' => $couponPayload['coupon_discount'] ?? null,
                'original_amount' => $amount,
                'counterparty' => [
                    'type' => 'MERCHANT',
                    'name' => $validated['merchant'],
                ],
            ],
        );

        if ($couponModel instanceof \App\Models\BenefitCoupon && is_array($couponPayload)) {
            $this->benefitCoupons->markRedeemed(
                $user,
                $couponModel,
                (string) $tx->tx_ref,
                $discount,
                [
                    'merchant' => (string) $validated['merchant'],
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
                    'merchant' => $validated['merchant'],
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
