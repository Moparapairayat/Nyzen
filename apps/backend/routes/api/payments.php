<?php

use App\Http\Controllers\Api\Payments\BillPayController;
use App\Http\Controllers\Api\Payments\MerchantPaymentController;
use App\Http\Controllers\Api\Payments\PaymentLinkController;
use App\Http\Controllers\Api\Payments\RequestMoneyController;
use Illuminate\Support\Facades\Route;

// Paying merchants and bills, and requesting money from other users.

Route::post('/wallet/payment/create', [MerchantPaymentController::class, 'paymentCreate'])->middleware('kyc.verified');
Route::get('/wallet/payment/history', [MerchantPaymentController::class, 'paymentHistory']);
Route::get('/wallet/bill-pay/create', [BillPayController::class, 'billPayCatalog']);
Route::get('/wallet/bill-pay/preview', [BillPayController::class, 'billPayPreview']);
Route::post('/wallet/bill-pay/create', [BillPayController::class, 'billPayCreate'])->middleware('kyc.verified');
Route::get('/wallet/bill-pay/history', [BillPayController::class, 'billPayHistory']);
Route::post('/wallet/bill-pay/saved/delete', [BillPayController::class, 'billPaySavedDelete']);
Route::post('/wallet/request-money/create', [RequestMoneyController::class, 'requestMoneyCreate']);
Route::get('/wallet/request-money/history', [RequestMoneyController::class, 'requestMoneyHistory']);
Route::get('/wallet/request-money/received-history', [RequestMoneyController::class, 'requestMoneyReceivedHistory']);
Route::post('/wallet/request-money/{requestId}/respond', [RequestMoneyController::class, 'requestMoneyRespond'])
    ->name('request-money.respond')
    ->middleware('kyc.verified');

// Payment links: made and shared by one person, paid by another from their wallet.
Route::get('/wallet/payment-links', [PaymentLinkController::class, 'index']);
Route::post('/wallet/payment-links', [PaymentLinkController::class, 'store']);
Route::get('/wallet/payment-links/{id}', [PaymentLinkController::class, 'show']);
Route::post('/wallet/payment-links/{id}/deactivate', [PaymentLinkController::class, 'deactivate']);
Route::get('/pay-links/{slug}', [PaymentLinkController::class, 'view']);
Route::post('/pay-links/{slug}/pay', [PaymentLinkController::class, 'pay'])->middleware('kyc.verified');
