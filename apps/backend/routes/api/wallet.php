<?php

use App\Http\Controllers\Api\CurrencyConversionController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\QrCodeController;
use App\Http\Controllers\Api\TransactionController;
use App\Http\Controllers\Api\UsdtSendController;
use App\Http\Controllers\Api\WalletController;
use App\Http\Controllers\Api\WalletFeatureController;
use Illuminate\Support\Facades\Route;

// Balances, conversion, the transaction list, sending to other NyZen users, and QR codes.

Route::get('/dashboard', [DashboardController::class, 'show']);
Route::get('/wallet/summary', [DashboardController::class, 'walletSummary']);
Route::get('/wallet/fx/rates', [CurrencyConversionController::class, 'rates']);
Route::post('/wallet/convert/quote', [CurrencyConversionController::class, 'quote']);
Route::post('/wallet/convert', [CurrencyConversionController::class, 'convert']);
Route::get('/wallet', [WalletController::class, 'show']);
Route::get('/wallet/transactions', [WalletFeatureController::class, 'transactions']);
Route::get('/wallet/transactions/{reference}', [WalletFeatureController::class, 'transactionDetails']);
Route::get('/wallet/transactions/{reference}/status', [WalletFeatureController::class, 'transactionStatus']);
Route::get('/wallet/transactions/{reference}/receipt', [WalletFeatureController::class, 'transactionReceipt']);
Route::get('/wallet/recipient/resolve', [WalletFeatureController::class, 'recipientResolve']);
Route::get('/wallet/recipient/recent', [WalletFeatureController::class, 'recipientRecent']);
Route::get('/wallet/recipient/favorites', [WalletFeatureController::class, 'recipientFavorites']);
Route::post('/wallet/recipient/favorite', [WalletFeatureController::class, 'recipientFavorite']);
Route::get('/wallet/transfer/preview', [WalletFeatureController::class, 'transferPreview']);
Route::get('/wallet/transfer/history', [WalletFeatureController::class, 'transferHistory']);
Route::post('/wallet/transfer', [WalletFeatureController::class, 'transfer'])->middleware('kyc.verified');
// Sending USDT out to an address of the customer's choosing.
Route::get('/wallet/usdt/send', [UsdtSendController::class, 'show']);
Route::post('/wallet/usdt/send', [UsdtSendController::class, 'store'])->middleware('kyc.verified');
Route::get('/wallet/usdt/send/{id}', [UsdtSendController::class, 'status'])->whereNumber('id');
Route::post('/wallet/dev/fund', [WalletFeatureController::class, 'devFund']);
Route::get('/qr-code', [QrCodeController::class, 'show']);
Route::post('/qr-code/scan', [QrCodeController::class, 'scan']);
Route::post('/qr-code/download', [QrCodeController::class, 'download']);
Route::post('/qr-code/remove', [QrCodeController::class, 'remove']);
Route::get('/transactions', [TransactionController::class, 'index']);
Route::get('/transactions/{transaction}', [TransactionController::class, 'show']);
