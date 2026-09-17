<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\BenefitCoupon;
use App\Models\BenefitOffer;
use App\Services\BenefitCouponService;
use App\Services\BenefitOfferService;
use App\Services\RewardService;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BenefitsController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly BenefitOfferService $benefitOffers,
        private readonly BenefitCouponService $benefitCoupons,
        private readonly RewardService $rewards,
    ) {}

    public function offers(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['nullable', 'string', 'max:40'],
            'category' => ['nullable', 'string', 'max:80'],
            'search' => ['nullable', 'string', 'max:120'],
            'saved' => ['nullable', 'boolean'],
            'claimed' => ['nullable', 'boolean'],
            'can_use' => ['nullable', 'boolean'],
            'featured' => ['nullable', 'boolean'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        return response()->json(
            $this->benefitOffers->listForUser($request->user(), $validated),
        );
    }

    public function showOffer(Request $request, BenefitOffer $offer): JsonResponse
    {
        return response()->json(
            $this->benefitOffers->detailForUser($request->user(), $offer),
        );
    }

    public function previewOffer(Request $request, BenefitOffer $offer): JsonResponse
    {
        $validated = $request->validate([
            'merchant' => ['required', 'string', 'max:140'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        return response()->json(
            $this->benefitOffers->previewForUser($request->user(), $offer, $validated),
        );
    }

    public function saveOffer(Request $request, BenefitOffer $offer): JsonResponse
    {
        return response()->json(
            $this->benefitOffers->saveForUser($request->user(), $offer, true),
        );
    }

    public function unsaveOffer(Request $request, BenefitOffer $offer): JsonResponse
    {
        return response()->json(
            $this->benefitOffers->saveForUser($request->user(), $offer, false),
        );
    }

    public function claimOffer(Request $request, BenefitOffer $offer): JsonResponse
    {
        return response()->json(
            $this->benefitOffers->claimForUser($request->user(), $offer),
        );
    }

    public function coupons(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'status' => ['nullable', 'string', 'max:40'],
            'category' => ['nullable', 'string', 'max:80'],
            'search' => ['nullable', 'string', 'max:120'],
            'saved' => ['nullable', 'boolean'],
            'used' => ['nullable', 'boolean'],
            'can_use' => ['nullable', 'boolean'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        return response()->json(
            $this->benefitCoupons->listForUser($request->user(), $validated),
        );
    }

    public function showCoupon(Request $request, BenefitCoupon $coupon): JsonResponse
    {
        return response()->json(
            $this->benefitCoupons->detailForUser($request->user(), $coupon),
        );
    }

    public function saveCoupon(Request $request, BenefitCoupon $coupon): JsonResponse
    {
        return response()->json(
            $this->benefitCoupons->saveForUser($request->user(), $coupon, true),
        );
    }

    public function unsaveCoupon(Request $request, BenefitCoupon $coupon): JsonResponse
    {
        return response()->json(
            $this->benefitCoupons->saveForUser($request->user(), $coupon, false),
        );
    }

    public function applyCoupon(Request $request, string $couponId): JsonResponse
    {
        $validated = $request->validate([
            'amount' => ['nullable', 'numeric', 'min:0'],
            'preview' => ['nullable', 'boolean'],
            'merchant' => ['nullable', 'string', 'max:140'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $coupon = BenefitCoupon::query()
            ->where('id', $couponId)
            ->orWhere('coupon_code', strtoupper($couponId))
            ->firstOrFail();

        return response()->json(
            $this->benefitCoupons->previewForUser($request->user(), $coupon, $validated),
        );
    }

    public function rewardsOverview(Request $request): JsonResponse
    {
        return response()->json(
            $this->rewards->overviewForUser($request->user()),
        );
    }

    public function rewardsHistory(Request $request): JsonResponse
    {
        return response()->json(
            $this->rewards->historyForUser($request->user()),
        );
    }

    public function rewardsRedeemCatalog(Request $request): JsonResponse
    {
        return response()->json(
            $this->rewards->redeemCatalogForUser($request->user()),
        );
    }

    public function rewardsRedeemSubmit(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'points' => ['required', 'integer', 'min:1'],
            'option_id' => ['nullable', 'string', 'max:80'],
            'option_title' => ['nullable', 'string', 'max:140'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        return response()->json(
            $this->rewards->redeemPointsForUser($request->user(), $validated),
        );
    }

    public function rewardsEarn(Request $request): JsonResponse
    {
        return response()->json(
            $this->rewards->earnDataForUser($request->user()),
        );
    }
}
