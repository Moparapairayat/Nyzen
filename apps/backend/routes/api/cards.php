<?php

use App\Http\Controllers\Api\PhysicalCardWaitlistController;
use App\Http\Controllers\Api\VirtualCardController;
use Illuminate\Support\Facades\Route;

// Virtual cards.

Route::get('/virtual-card/list', [VirtualCardController::class, 'index']);
// The few questions the card partner asks once, and where its check of them stands.
Route::get('/virtual-card/profile', [VirtualCardController::class, 'profile']);
Route::post('/virtual-card/profile', [VirtualCardController::class, 'saveProfile'])->middleware('kyc.verified');
Route::get('/virtual-card/view/{id}', [VirtualCardController::class, 'show']);
Route::post('/virtual-card/store', [VirtualCardController::class, 'store'])->middleware('kyc.verified');
Route::post('/virtual-card/add/fund/{id}', [VirtualCardController::class, 'addFund'])->middleware('kyc.verified');
Route::post('/virtual-card/withdraw/{id}', [VirtualCardController::class, 'withdraw']);
Route::post('/virtual-card/controls/{id}', [VirtualCardController::class, 'controls']);
Route::post('/virtual-card/settings/{id}', [VirtualCardController::class, 'settings']);
Route::post('/virtual-card/cancel/{id}', [VirtualCardController::class, 'cancel']);
Route::post('/virtual-card/confidential/{id}', [VirtualCardController::class, 'confidential']);
Route::post('/virtual-card/refresh/{id}', [VirtualCardController::class, 'refresh']);
Route::get('/virtual-card/transaction', [VirtualCardController::class, 'transaction']);
Route::get('/virtual-card/transaction/export', [VirtualCardController::class, 'transactionExport']);
Route::get('/virtual-card/transaction/{id}', [VirtualCardController::class, 'transactionDetails']);

// The line for the physical card, until it can be ordered.
Route::get('/physical-card/waitlist', [PhysicalCardWaitlistController::class, 'show']);
Route::post('/physical-card/waitlist', [PhysicalCardWaitlistController::class, 'join'])->middleware('throttle:10,1');
Route::delete('/physical-card/waitlist', [PhysicalCardWaitlistController::class, 'leave'])->middleware('throttle:10,1');
