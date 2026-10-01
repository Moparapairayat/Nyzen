<?php

use App\Http\Controllers\Api\VirtualCardController;
use Illuminate\Support\Facades\Route;

// Virtual cards.

Route::get('/virtual-card/list', [VirtualCardController::class, 'index']);
Route::get('/virtual-card/view/{id}', [VirtualCardController::class, 'show']);
Route::post('/virtual-card/store', [VirtualCardController::class, 'store'])->middleware('kyc.verified');
Route::post('/virtual-card/add/fund/{id}', [VirtualCardController::class, 'addFund'])->middleware('kyc.verified');
Route::post('/virtual-card/withdraw/{id}', [VirtualCardController::class, 'withdraw']);
Route::post('/virtual-card/upgrade-limit/{id}', [VirtualCardController::class, 'upgradeLimit']);
Route::post('/virtual-card/controls/{id}', [VirtualCardController::class, 'controls']);
Route::post('/virtual-card/settings/{id}', [VirtualCardController::class, 'settings']);
Route::post('/virtual-card/cancel/{id}', [VirtualCardController::class, 'cancel']);
Route::post('/virtual-card/confidential/{id}', [VirtualCardController::class, 'confidential']);
Route::post('/virtual-card/refresh/{id}', [VirtualCardController::class, 'refresh']);
Route::get('/virtual-card/transaction', [VirtualCardController::class, 'transaction']);
Route::get('/virtual-card/transaction/export', [VirtualCardController::class, 'transactionExport']);
Route::get('/virtual-card/transaction/{id}', [VirtualCardController::class, 'transactionDetails']);
