<?php

use App\Http\Controllers\Api\AddMoney\AddMoneyGatewayController;
use App\Http\Controllers\Api\KycController;
use Illuminate\Support\Facades\Route;

// Where identity and payment providers call back; each checks its own signature.

Route::post('/kyc/didit/webhook', [KycController::class, 'diditWebhook'])
    ->middleware('throttle:webhooks');
Route::get('/kyc/didit/callback', [KycController::class, 'diditCallback'])
    ->middleware('throttle:webhooks');
Route::get('/wallet/add-money/bkash/callback', [AddMoneyGatewayController::class, 'bkashAddMoneyCallback'])
    ->name('wallet.add-money.bkash.callback')
    ->middleware('throttle:webhooks');
Route::get('/wallet/add-money/bkash/return', [AddMoneyGatewayController::class, 'bkashAddMoneyReturn'])
    ->name('wallet.add-money.bkash.return')
    ->middleware('throttle:webhooks');
Route::get('/wallet/add-money/dodo/return', [AddMoneyGatewayController::class, 'dodoAddMoneyReturn'])
    ->name('wallet.add-money.dodo.return')
    ->middleware('throttle:webhooks');
Route::post('/wallet/add-money/dodo/webhook', [AddMoneyGatewayController::class, 'dodoAddMoneyWebhook'])
    ->middleware('throttle:webhooks');
Route::post('/wallet/add-money/webhook', [AddMoneyGatewayController::class, 'addMoneyWebhook'])
    ->middleware('throttle:webhooks');
