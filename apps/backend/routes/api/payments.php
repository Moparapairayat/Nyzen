<?php

use App\Http\Controllers\Api\WalletFundingController;
use Illuminate\Support\Facades\Route;

// Paying merchants and bills, and requesting money from other users.

Route::post('/wallet/payment/create', [WalletFundingController::class, 'paymentCreate']);
Route::get('/wallet/payment/history', [WalletFundingController::class, 'paymentHistory']);
Route::get('/wallet/bill-pay/create', [WalletFundingController::class, 'billPayCatalog']);
Route::get('/wallet/bill-pay/preview', [WalletFundingController::class, 'billPayPreview']);
Route::post('/wallet/bill-pay/create', [WalletFundingController::class, 'billPayCreate']);
Route::get('/wallet/bill-pay/history', [WalletFundingController::class, 'billPayHistory']);
Route::post('/wallet/bill-pay/saved/delete', [WalletFundingController::class, 'billPaySavedDelete']);
Route::post('/wallet/request-money/create', [WalletFundingController::class, 'requestMoneyCreate']);
Route::get('/wallet/request-money/history', [WalletFundingController::class, 'requestMoneyHistory']);
Route::get('/wallet/request-money/received-history', [WalletFundingController::class, 'requestMoneyReceivedHistory']);
Route::post('/wallet/request-money/{requestId}/respond', [WalletFundingController::class, 'requestMoneyRespond']);
