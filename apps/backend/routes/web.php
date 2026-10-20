<?php

use App\Http\Controllers\Api\VirtualCardController;
use Illuminate\Support\Facades\Route;

// The API serves no pages; anyone opening its address lands on the website.
Route::get('/', fn () => redirect()->away(config('app.landing_url')));

// ZiiroPay's webhook, also taken without the /api/v1 prefix.
Route::match(['get', 'post'], '/webhooks/ziiropay/{token?}', [VirtualCardController::class, 'providerWebhook'])
    ->middleware('throttle:webhooks');
