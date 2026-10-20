<?php

use App\Http\Controllers\Api\AddMoney\AddMoneyGatewayController;
use App\Http\Controllers\Api\KycController;
use App\Http\Controllers\Api\VirtualCardController;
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
Route::post('/wallet/add-money/webhook', [AddMoneyGatewayController::class, 'addMoneyWebhook'])
    ->middleware('throttle:webhooks');
// ZiiroPay's webhook, set once in its dashboard, for card and USDT (coin) events alike. Unsigned,
// so the token only routes it; every card and deposit is re-read from ZiiroPay before anything changes.
Route::match(['get', 'post'], '/webhooks/ziiropay/{token?}', [VirtualCardController::class, 'providerWebhook'])
    ->middleware('throttle:webhooks');
