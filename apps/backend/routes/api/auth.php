<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AuthLegacyController;
use Illuminate\Support\Facades\Route;

// Signing up, signing in and recovering a password or PIN.

Route::post('/auth/username/check', [AuthController::class, 'checkUsername'])
    ->middleware('throttle:auth-lookup');
Route::get('/auth/username/policy', [AuthController::class, 'usernamePolicy'])
    ->middleware('throttle:auth-lookup');
Route::post('/auth/mobile/otp/start', [AuthController::class, 'mobileOtpStart'])
    ->middleware('throttle:auth-lookup');
Route::post('/auth/mobile/otp/verify', [AuthController::class, 'mobileOtpVerify'])
    ->middleware('throttle:auth');
Route::post('/auth/mobile/check', [AuthController::class, 'checkMobile'])
    ->middleware('throttle:auth-lookup');
Route::get('/auth/pin/policy', [AuthController::class, 'pinPolicy'])
    ->middleware('throttle:auth-lookup');
Route::post('/auth/password/check', [AuthController::class, 'checkPassword'])
    ->middleware('throttle:auth-lookup');
Route::post('/auth/email/check', [AuthController::class, 'checkEmail'])
    ->middleware('throttle:auth-lookup');
Route::post('/auth/register/draft/status', [AuthController::class, 'registerDraftStatus'])
    ->middleware('throttle:auth-lookup');
Route::post('/auth/register/draft/reset', [AuthController::class, 'registerDraftReset'])
    ->middleware('throttle:auth-lookup');
Route::post('/auth/register/draft/update', [AuthController::class, 'updateRegisterDraft'])
    ->middleware('throttle:auth-lookup');
Route::post('/auth/register/otp/start', [AuthController::class, 'registerOtpStart'])
    ->middleware('throttle:auth');
Route::post('/auth/register/otp/verify', [AuthController::class, 'registerOtpVerify'])
    ->middleware('throttle:auth');
Route::post('/auth/password/reset/start', [AuthController::class, 'passwordResetStart'])
    ->middleware('throttle:auth');
Route::post('/auth/password/reset/verify', [AuthController::class, 'passwordResetVerify'])
    ->middleware('throttle:auth');
Route::post('/auth/password/reset/confirm', [AuthController::class, 'passwordResetConfirm'])
    ->middleware('throttle:auth');
Route::post('/auth/pin/reset/start', [AuthController::class, 'pinResetStart'])
    ->middleware('throttle:auth');
Route::post('/auth/pin/reset/verify', [AuthController::class, 'pinResetVerify'])
    ->middleware('throttle:auth');
Route::post('/auth/pin/reset/confirm', [AuthController::class, 'pinResetConfirm'])
    ->middleware('throttle:auth');
Route::post('/auth/login/start', [AuthLegacyController::class, 'loginStart'])
    ->middleware('throttle:auth');
Route::post('/auth/login/verify-email-otp', [AuthLegacyController::class, 'loginVerifyEmailOtp'])
    ->middleware('throttle:auth');
Route::post('/auth/login/resend-email-otp', [AuthLegacyController::class, 'loginResendEmailOtp'])
    ->middleware('throttle:auth');
Route::post('/auth/login/verify-pin', [AuthLegacyController::class, 'loginVerifyPin'])
    ->middleware('throttle:auth');
Route::post('/auth/refresh', [AuthLegacyController::class, 'refreshSession'])
    ->middleware('throttle:auth');
Route::post('/auth/check-token', [AuthLegacyController::class, 'checkToken'])
    ->middleware('throttle:auth');
Route::post('/auth/register', [AuthController::class, 'register'])
    ->middleware('throttle:auth');
Route::post('/auth/login', [AuthController::class, 'login'])
    ->middleware('throttle:auth');
Route::post('/auth/social', [AuthController::class, 'socialSignIn'])
    ->middleware('throttle:auth');
Route::post('/auth/biometric', [AuthController::class, 'biometricLogin'])
    ->middleware('throttle:auth');
