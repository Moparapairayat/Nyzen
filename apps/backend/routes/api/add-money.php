<?php

use App\Http\Controllers\Api\AddMoney\AddMoneyController;
use Illuminate\Support\Facades\Route;

// Adding money to the wallet.

Route::get('/wallet/add-money/methods', [AddMoneyController::class, 'addMoneyMethods']);
Route::post('/wallet/add-money/intent', [AddMoneyController::class, 'addMoneyIntent']);
Route::get('/wallet/add-money/intent/{intentId}', [AddMoneyController::class, 'addMoneyIntentStatus']);
Route::post('/wallet/add-money/intent/{intentId}/confirm', [AddMoneyController::class, 'addMoneyConfirm']);
Route::get('/wallet/add-money/history', [AddMoneyController::class, 'addMoneyHistory']);
