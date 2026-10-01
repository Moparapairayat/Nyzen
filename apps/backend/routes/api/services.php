<?php

use App\Http\Controllers\Api\Services\AirtimeController;
use App\Http\Controllers\Api\Services\EducationFeeController;
use App\Http\Controllers\Api\Services\MfsController;
use Illuminate\Support\Facades\Route;

// Airtime, mobile wallet transfers and education fees.

Route::get('/airtime/countries', [AirtimeController::class, 'airtimeCountries']);
Route::get('/airtime/operators-by-country/{countryCode}', [AirtimeController::class, 'airtimeOperatorsByCountry']);
Route::get('/airtime/operator-detect', [AirtimeController::class, 'airtimeDetectOperator']);
Route::get('/airtime/verify-receipt', [AirtimeController::class, 'airtimeVerifyReceipt']);
Route::post('/airtime/store', [AirtimeController::class, 'airtimeStore'])->middleware('kyc.verified');
Route::get('/airtime/history', [AirtimeController::class, 'airtimeHistory']);
Route::get('/mfs/create', [MfsController::class, 'mfsCreate']);
Route::get('/mfs/preview', [MfsController::class, 'mfsPreview']);
Route::post('/mfs/store', [MfsController::class, 'mfsStore'])->middleware('kyc.verified');
Route::get('/mfs/history', [MfsController::class, 'mfsHistory']);
Route::get('/mfs/details/{id}', [MfsController::class, 'mfsDetails']);
Route::post('/mfs/verify-account', [MfsController::class, 'mfsVerifyAccount'])
    ->middleware('throttle:auth-lookup');
Route::post('/mfs/{id}/cancel', [MfsController::class, 'mfsCancel'])
    ->middleware('throttle:auth');
Route::get('/education-fee/create', [EducationFeeController::class, 'educationCreate']);
Route::get('/education-fee/preview', [EducationFeeController::class, 'educationPreview']);
Route::post('/education-fee/store', [EducationFeeController::class, 'educationStore'])->middleware('kyc.verified');
Route::get('/education-fee/history', [EducationFeeController::class, 'educationHistory']);
Route::get('/education-fee/details/{id}', [EducationFeeController::class, 'educationDetails']);
