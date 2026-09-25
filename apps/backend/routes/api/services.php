<?php

use App\Http\Controllers\Api\ServiceModuleController;
use Illuminate\Support\Facades\Route;

// Airtime, mobile wallet transfers and education fees.

Route::get('/airtime/countries', [ServiceModuleController::class, 'airtimeCountries']);
Route::get('/airtime/operators-by-country/{countryCode}', [ServiceModuleController::class, 'airtimeOperatorsByCountry']);
Route::get('/airtime/operator-detect', [ServiceModuleController::class, 'airtimeDetectOperator']);
Route::get('/airtime/verify-receipt', [ServiceModuleController::class, 'airtimeVerifyReceipt']);
Route::post('/airtime/store', [ServiceModuleController::class, 'airtimeStore']);
Route::get('/airtime/history', [ServiceModuleController::class, 'airtimeHistory']);
Route::get('/mfs/create', [ServiceModuleController::class, 'mfsCreate']);
Route::get('/mfs/preview', [ServiceModuleController::class, 'mfsPreview']);
Route::post('/mfs/store', [ServiceModuleController::class, 'mfsStore']);
Route::get('/mfs/history', [ServiceModuleController::class, 'mfsHistory']);
Route::get('/mfs/details/{id}', [ServiceModuleController::class, 'mfsDetails']);
Route::get('/education-fee/create', [ServiceModuleController::class, 'educationCreate']);
Route::get('/education-fee/preview', [ServiceModuleController::class, 'educationPreview']);
Route::post('/education-fee/store', [ServiceModuleController::class, 'educationStore']);
Route::get('/education-fee/history', [ServiceModuleController::class, 'educationHistory']);
Route::get('/education-fee/details/{id}', [ServiceModuleController::class, 'educationDetails']);
