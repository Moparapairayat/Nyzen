<?php

use App\Http\Controllers\Api\AddMoney\AddMoneyController;
use App\Http\Controllers\Api\AddMoney\UsdtDepositController;
use Illuminate\Support\Facades\Route;

// Adding money to the wallet.

Route::get('/wallet/add-money/methods', [AddMoneyController::class, 'addMoneyMethods']);
Route::post('/wallet/add-money/intent', [AddMoneyController::class, 'addMoneyIntent']);
Route::get('/wallet/add-money/intent/{intentId}', [AddMoneyController::class, 'addMoneyIntentStatus']);
Route::post('/wallet/add-money/intent/{intentId}/confirm', [AddMoneyController::class, 'addMoneyConfirm']);
Route::get('/wallet/add-money/history', [AddMoneyController::class, 'addMoneyHistory']);

// USDT (TRC20): the customer's own deposit address and what has arrived on it.
Route::get('/wallet/add-money/usdt', [UsdtDepositController::class, 'show']);
Route::post('/wallet/add-money/usdt/check', [UsdtDepositController::class, 'check']);
Route::post('/wallet/add-money/usdt/credit-currency', [UsdtDepositController::class, 'creditCurrency']);
