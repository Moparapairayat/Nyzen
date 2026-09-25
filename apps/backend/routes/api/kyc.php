<?php

use App\Http\Controllers\Api\KycController;
use Illuminate\Support\Facades\Route;

// Identity verification.

Route::post('/kyc/didit/session', [KycController::class, 'diditSessionStart']);
Route::get('/kyc/didit/session', [KycController::class, 'diditSessionStatus']);
Route::get('/kyc/monitoring', [KycController::class, 'monitoring']);
Route::get('/kyc/provider-health', [KycController::class, 'providerHealth']);
Route::get('/kyc', [KycController::class, 'index']);
Route::post('/kyc', [KycController::class, 'submit']);
Route::get('/kyc/{kycSubmission}', [KycController::class, 'show']);
Route::post('/kyc/{kycSubmission}/resubmit', [KycController::class, 'resubmit']);
