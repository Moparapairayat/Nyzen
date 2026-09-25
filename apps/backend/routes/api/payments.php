<?php

use App\Http\Controllers\Api\Payments\BillPayController;
use App\Http\Controllers\Api\Payments\MerchantPaymentController;
use App\Http\Controllers\Api\Payments\RequestMoneyController;
use Illuminate\Support\Facades\Route;

// Paying merchants and bills, and requesting money from other users.

Route::post('/wallet/payment/create', [MerchantPaymentController::class, 'paymentCreate']);
Route::get('/wallet/payment/history', [MerchantPaymentController::class, 'paymentHistory']);
Route::get('/wallet/bill-pay/create', [BillPayController::class, 'billPayCatalog']);
Route::get('/wallet/bill-pay/preview', [BillPayController::class, 'billPayPreview']);
Route::post('/wallet/bill-pay/create', [BillPayController::class, 'billPayCreate']);
Route::get('/wallet/bill-pay/history', [BillPayController::class, 'billPayHistory']);
Route::post('/wallet/bill-pay/saved/delete', [BillPayController::class, 'billPaySavedDelete']);
Route::post('/wallet/request-money/create', [RequestMoneyController::class, 'requestMoneyCreate']);
Route::get('/wallet/request-money/history', [RequestMoneyController::class, 'requestMoneyHistory']);
Route::get('/wallet/request-money/received-history', [RequestMoneyController::class, 'requestMoneyReceivedHistory']);
Route::post('/wallet/request-money/{requestId}/respond', [RequestMoneyController::class, 'requestMoneyRespond']);
