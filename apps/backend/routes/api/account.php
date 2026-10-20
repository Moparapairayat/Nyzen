<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AuthLegacyController;
use App\Http\Controllers\Api\TrustedDeviceController;
use App\Http\Controllers\Api\UserProfileController;
use Illuminate\Support\Facades\Route;

// The signed-in person: session, security, profile, notifications, devices and preferences.

Route::get('/auth/me', [AuthController::class, 'me']);
Route::post('/auth/logout', [AuthController::class, 'logout']);
Route::get('/auth/security/status', [AuthLegacyController::class, 'securityStatus']);
Route::post('/auth/security/change-password', [AuthLegacyController::class, 'securityChangePassword'])
    ->middleware('throttle:password-change');
Route::post('/auth/security/change-pin', [AuthLegacyController::class, 'securityChangePin'])
    ->middleware('throttle:auth');
Route::post('/auth/security/biometric', [AuthLegacyController::class, 'securityBiometric']);
Route::get('/auth/devices', [TrustedDeviceController::class, 'index']);
Route::post('/auth/devices', [TrustedDeviceController::class, 'store'])->middleware('throttle:auth');
Route::delete('/auth/devices/{deviceId}', [TrustedDeviceController::class, 'destroy']);
Route::post('/auth/security/two-factor', [AuthLegacyController::class, 'securityTwoFactor']);
Route::get('/user-info', [UserProfileController::class, 'userInfo']);
Route::post('/profile-setting', [UserProfileController::class, 'profileSetting']);
// A few photos a minute is plenty for anyone choosing one.
Route::post('/profile/avatar', [UserProfileController::class, 'uploadAvatar'])->middleware('throttle:5,1');
Route::delete('/profile/avatar', [UserProfileController::class, 'removeAvatar']);
Route::post('/change-password', [UserProfileController::class, 'changePassword'])->middleware('throttle:password-change');
Route::post('/user-data-submit', [UserProfileController::class, 'userDataSubmit']);
Route::get('/notification/settings', [UserProfileController::class, 'notificationSettings']);
Route::post('/notification/settings', [UserProfileController::class, 'updateNotificationSettings']);
Route::get('/push-notifications', [UserProfileController::class, 'notifications']);
Route::post('/push-notifications/read/{id}', [UserProfileController::class, 'notificationRead']);
Route::post('/push-notifications/read-all', [UserProfileController::class, 'notificationReadAll']);
Route::post('/delete-account', [UserProfileController::class, 'deleteAccount']);
Route::post('/user/exist', [UserProfileController::class, 'checkUser']);
Route::post('/merchant/exist', [UserProfileController::class, 'checkMerchant']);
Route::post('/add-device-token', [UserProfileController::class, 'addDeviceToken']);
Route::get('/profile/active-devices', [UserProfileController::class, 'activeDevices']);
Route::post('/profile/active-devices/{id}/revoke', [UserProfileController::class, 'revokeDevice']);
Route::post('/profile/active-devices/revoke-all', [UserProfileController::class, 'revokeAllDevices']);
Route::get('/profile/preferences/app', [UserProfileController::class, 'appPreferences']);
Route::post('/profile/preferences/app', [UserProfileController::class, 'updateAppPreferences']);
Route::get('/profile/preferences/privacy', [UserProfileController::class, 'privacySettings']);
Route::post('/profile/preferences/privacy', [UserProfileController::class, 'updatePrivacySettings']);
Route::post('/profile/preferences/privacy/data-export', [UserProfileController::class, 'requestPrivacyDataExport']);
