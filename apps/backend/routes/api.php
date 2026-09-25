<?php

use App\Services\DiditService;
use Illuminate\Support\Facades\Route;

/*
 * The API. Each area's routes live in routes/api/<area>.php; this file only decides which
 * are open to anyone and which need a signed-in session.
 */

Route::get('/health', function () {
    /** @var DiditService $didit */
    $didit = app(DiditService::class);
    $diditHealth = $didit->health();

    return response()->json([
        'status' => $diditHealth['ok'] ? 'ok' : 'warning',
        'service' => 'nyzen-backend',
        'didit' => [
            'ok' => $diditHealth['ok'],
            'environment' => $diditHealth['environment'],
            'warnings' => $diditHealth['warnings'],
        ],
    ]);
});

Route::prefix('v1')->group(function (): void {
    foreach (['public', 'auth', 'webhooks'] as $area) {
        require __DIR__."/api/{$area}.php";
    }

    Route::middleware(['auth:sanctum', 'throttle:api', 'module.guard', 'idempotency'])->group(function (): void {
        foreach (['account', 'statements', 'wallet', 'add-money', 'payments', 'benefits', 'banking', 'services', 'support', 'kyc', 'cards'] as $area) {
            require __DIR__."/api/{$area}.php";
        }
    });
});
