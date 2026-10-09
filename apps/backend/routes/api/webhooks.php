<?php

use App\Http\Controllers\Api\AddMoney\AddMoneyGatewayController;
use App\Http\Controllers\Api\AddMoney\UsdtDepositController;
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
// Strowallet's USDT webhook. Unsigned, so the secret in the path only routes it; the deposit is
// confirmed against Strowallet's history before anything is credited.
Route::post('/webhooks/usdt/{token}', [UsdtDepositController::class, 'webhook'])
    ->where('token', '[A-Za-z0-9]{48}')
    ->middleware('throttle:webhooks');
// Strowallet / ZiiroPay card webhook, set once in their dashboard. Unsigned, so the token only routes it;
// every card is re-read from Strowallet/ZiiroPay before anything changes.
Route::match(['get', 'post'], '/webhooks/strowallet/{token?}', [VirtualCardController::class, 'providerWebhook'])
    ->middleware('throttle:webhooks');
Route::match(['get', 'post'], '/webhooks/ziiropay/{token?}', [VirtualCardController::class, 'providerWebhook'])
    ->middleware('throttle:webhooks');

