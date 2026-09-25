<?php

use App\Http\Controllers\Api\SupportTicketController;
use Illuminate\Support\Facades\Route;

// Support tickets.

Route::get('/ticket', [SupportTicketController::class, 'index']);
Route::post('/ticket/create', [SupportTicketController::class, 'store']);
Route::get('/ticket/view/{id}', [SupportTicketController::class, 'view']);
Route::post('/ticket/reply/{id}', [SupportTicketController::class, 'reply']);
Route::post('/ticket/close/{id}', [SupportTicketController::class, 'close']);
Route::post('/ticket/upload', [SupportTicketController::class, 'upload']);
Route::get('/ticket/download/{id}', [SupportTicketController::class, 'download']);
