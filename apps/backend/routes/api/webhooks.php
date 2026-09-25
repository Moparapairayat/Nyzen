<?php

use App\Http\Controllers\Api\KycController;
use App\Http\Controllers\Api\WalletFundingController;
use Illuminate\Support\Facades\Route;

// Where identity and payment providers call back; each checks its own signature.

Route::post('/kyc/didit/webhook', [KycController::class, 'diditWebhook']);
Route::get('/kyc/didit/callback', [KycController::class, 'diditCallback']);
Route::get('/wallet/add-money/bkash/callback', [WalletFundingController::class, 'bkashAddMoneyCallback'])
    ->name('wallet.add-money.bkash.callback');
Route::get('/wallet/add-money/bkash/return', [WalletFundingController::class, 'bkashAddMoneyReturn'])
    ->name('wallet.add-money.bkash.return');
Route::get('/wallet/add-money/dodo/return', [WalletFundingController::class, 'dodoAddMoneyReturn'])
    ->name('wallet.add-money.dodo.return');
Route::post('/wallet/add-money/dodo/webhook', [WalletFundingController::class, 'dodoAddMoneyWebhook']);
Route::post('/wallet/add-money/webhook', [WalletFundingController::class, 'addMoneyWebhook']);
