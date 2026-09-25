<?php

use App\Http\Controllers\Api\BenefitsController;
use Illuminate\Support\Facades\Route;

// Coupons and rewards.

Route::get('/benefits/coupons', [BenefitsController::class, 'coupons']);
Route::get('/benefits/coupons/{coupon}', [BenefitsController::class, 'showCoupon']);
Route::post('/benefits/coupons/{coupon}/save', [BenefitsController::class, 'saveCoupon']);
Route::delete('/benefits/coupons/{coupon}/save', [BenefitsController::class, 'unsaveCoupon']);
Route::post('/benefits/coupons/{couponId}/apply', [BenefitsController::class, 'applyCoupon']);
Route::get('/benefits/rewards/overview', [BenefitsController::class, 'rewardsOverview']);
Route::get('/benefits/rewards/history', [BenefitsController::class, 'rewardsHistory']);
Route::get('/benefits/rewards/redeem', [BenefitsController::class, 'rewardsRedeemCatalog']);
Route::post('/benefits/rewards/redeem', [BenefitsController::class, 'rewardsRedeemSubmit']);
Route::get('/benefits/rewards/earn', [BenefitsController::class, 'rewardsEarn']);
