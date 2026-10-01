<?php

use App\Http\Controllers\Api\BankingController;
use Illuminate\Support\Facades\Route;

// Bank transfers, bank accounts and saved beneficiaries.

Route::get('/bank-transfer/create', [BankingController::class, 'create']);
Route::get('/bank-transfer/preview', [BankingController::class, 'preview']);
Route::post('/bank-transfer/store', [BankingController::class, 'store'])->middleware('kyc.verified');
Route::get('/bank-transfer/history', [BankingController::class, 'history']);
Route::get('/bank-transfer/details/{id}', [BankingController::class, 'details']);
Route::post('/bank-transfer/{id}/cancel', [BankingController::class, 'cancel'])
    ->middleware('throttle:auth');
Route::get('/bank-transfer/lookup', [BankingController::class, 'lookup'])
    ->middleware('throttle:auth-lookup');
Route::post('/bank-transfer/verify-name', [BankingController::class, 'verifyName'])
    ->middleware('throttle:auth-lookup');
Route::get('/wallet/account-details/payers', [BankingController::class, 'accountPayers']);
Route::get('/bank-transfer/account', [BankingController::class, 'accountIndex']);
Route::post('/bank-transfer/account', [BankingController::class, 'accountStore']);
Route::get('/bank-transfer/account-details/{id}', [BankingController::class, 'accountDetails']);
Route::post('/bank-transfer/account/{id}/default', [BankingController::class, 'accountSetDefault']);
Route::post('/bank-transfer/account/{id}/pay-due', [BankingController::class, 'accountPayDue']);
Route::get('/bank-transfer/beneficiaries', [BankingController::class, 'beneficiariesIndex']);
Route::post('/bank-transfer/beneficiaries', [BankingController::class, 'beneficiariesStore']);
Route::delete('/bank-transfer/beneficiaries/{id}', [BankingController::class, 'beneficiaryDelete']);
