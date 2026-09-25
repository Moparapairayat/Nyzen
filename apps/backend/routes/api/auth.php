<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AuthLegacyController;
use Illuminate\Support\Facades\Route;

// Signing up, signing in and recovering a password or PIN.

Route::post('/auth/username/check', [AuthController::class, 'checkUsername']);
Route::get('/auth/username/policy', [AuthController::class, 'usernamePolicy']);
Route::post('/auth/mobile/check', [AuthController::class, 'checkMobile']);
Route::get('/auth/pin/policy', [AuthController::class, 'pinPolicy']);
Route::post('/auth/email/check', [AuthController::class, 'checkEmail']);
Route::post('/auth/register/draft/status', [AuthController::class, 'registerDraftStatus']);
Route::post('/auth/register/draft/reset', [AuthController::class, 'registerDraftReset']);
Route::post('/auth/register/draft/update', [AuthController::class, 'updateRegisterDraft']);
Route::post('/auth/register/otp/start', [AuthController::class, 'registerOtpStart']);
Route::post('/auth/register/otp/verify', [AuthController::class, 'registerOtpVerify']);
Route::post('/auth/password/reset/start', [AuthController::class, 'passwordResetStart']);
Route::post('/auth/password/reset/verify', [AuthController::class, 'passwordResetVerify']);
Route::post('/auth/password/reset/confirm', [AuthController::class, 'passwordResetConfirm']);
Route::post('/auth/pin/reset/start', [AuthController::class, 'pinResetStart']);
Route::post('/auth/pin/reset/verify', [AuthController::class, 'pinResetVerify']);
Route::post('/auth/pin/reset/confirm', [AuthController::class, 'pinResetConfirm']);
Route::post('/auth/login/start', [AuthLegacyController::class, 'loginStart']);
Route::post('/auth/login/verify-email-otp', [AuthLegacyController::class, 'loginVerifyEmailOtp']);
Route::post('/auth/login/resend-email-otp', [AuthLegacyController::class, 'loginResendEmailOtp']);
Route::post('/auth/login/verify-pin', [AuthLegacyController::class, 'loginVerifyPin']);
Route::post('/auth/refresh', [AuthLegacyController::class, 'refreshSession']);
Route::post('/auth/authentication', [AuthLegacyController::class, 'authentication']);
Route::post('/auth/verify-otp', [AuthLegacyController::class, 'verifyOtp']);
Route::post('/auth/check-token', [AuthLegacyController::class, 'checkToken']);
Route::post('/auth/register', [AuthController::class, 'register']);
Route::post('/auth/login', [AuthController::class, 'login']);
