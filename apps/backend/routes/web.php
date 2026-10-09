<?php

use App\Http\Controllers\Api\VirtualCardController;
use Illuminate\Support\Facades\Route;

// The API serves no pages; anyone opening its address lands on the website.
Route::get('/', fn () => redirect()->away(config('app.landing_url')));

// Direct provider webhooks entered without /api/v1 prefix
Route::match(['get', 'post'], '/webhooks/ziiropay/{token?}', [VirtualCardController::class, 'providerWebhook']);
Route::match(['get', 'post'], '/webhooks/strowallet/{token?}', [VirtualCardController::class, 'providerWebhook']);

