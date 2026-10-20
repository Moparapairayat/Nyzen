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

// USDT and USDC: the customer's own deposit address per coin and network, and what has arrived.
Route::get('/wallet/add-money/usdt', [UsdtDepositController::class, 'show']);
Route::post('/wallet/add-money/usdt/check', [UsdtDepositController::class, 'check']);
Route::post('/wallet/add-money/usdt/credit-currency', [UsdtDepositController::class, 'creditCurrency']);
