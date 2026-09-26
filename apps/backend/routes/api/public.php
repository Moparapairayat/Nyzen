<?php

use App\Http\Controllers\Api\AppConfigController;
use App\Http\Controllers\Api\CountryController;
use App\Http\Controllers\Api\PublicPagesController;
use App\Http\Controllers\Api\WaitlistController;
use Illuminate\Support\Facades\Route;

// Open to anyone: the launch waitlist, app settings and the country list.

// The landing page's launch waitlist; public, and throttled against spam.
Route::post('/waitlist', [WaitlistController::class, 'join'])->middleware('throttle:10,1');
Route::get('/waitlist/stats', [WaitlistController::class, 'stats'])->middleware('throttle:60,1');
Route::get('/waitlist/{code}', [WaitlistController::class, 'show'])
    ->where('code', '[A-Za-z0-9]{4,16}')
    ->middleware('throttle:30,1');
Route::get('/general-setting', [AppConfigController::class, 'generalSetting']);
Route::get('/policies', [AppConfigController::class, 'policies']);
Route::get('/faq', [AppConfigController::class, 'faq']);
Route::get('/module-setting', [AppConfigController::class, 'moduleSetting']);
Route::get('/language/{key}', [AppConfigController::class, 'language']);
Route::get('/limit-charge', [AppConfigController::class, 'limitCharge']);
Route::get('/countries', [CountryController::class, 'index']);
Route::get('/get-countries', [CountryController::class, 'index']);

// What the website shows to people who are not signed in.
Route::get('/public/pay-links/{slug}', [PublicPagesController::class, 'payLink'])
    ->where('slug', '[a-z0-9]{6,24}')
    ->middleware('throttle:auth-lookup');
Route::get('/public/statements/verify', [PublicPagesController::class, 'verifyStatement'])
    ->middleware('throttle:auth-lookup');
Route::post('/public/contact', [PublicPagesController::class, 'contact'])
    ->middleware('throttle:5,10');
Route::post('/public/account-deletion/start', [PublicPagesController::class, 'accountDeletionStart'])
    ->middleware('throttle:auth');
Route::post('/public/account-deletion/confirm', [PublicPagesController::class, 'accountDeletionConfirm'])
    ->middleware('throttle:auth');
