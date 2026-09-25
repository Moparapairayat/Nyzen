<?php

use App\Http\Controllers\Api\WalletFundingController;
use Illuminate\Support\Facades\Route;

// Adding money to the wallet.

Route::get('/wallet/add-money/methods', [WalletFundingController::class, 'addMoneyMethods']);
Route::post('/wallet/add-money/intent', [WalletFundingController::class, 'addMoneyIntent']);
Route::get('/wallet/add-money/intent/{intentId}', [WalletFundingController::class, 'addMoneyIntentStatus']);
Route::post('/wallet/add-money/intent/{intentId}/confirm', [WalletFundingController::class, 'addMoneyConfirm']);
Route::get('/wallet/add-money/history', [WalletFundingController::class, 'addMoneyHistory']);
