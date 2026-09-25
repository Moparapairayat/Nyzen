<?php

use App\Http\Controllers\Api\UserProfileController;
use Illuminate\Support\Facades\Route;

// Monthly statements and where they are emailed.

Route::get('/statements', [UserProfileController::class, 'statements']);
Route::get('/statements/preferences', [UserProfileController::class, 'statementPreferences']);
Route::post('/statements/preferences', [UserProfileController::class, 'updateStatementPreferences']);
Route::post('/statements/email', [UserProfileController::class, 'emailStatement']);
Route::post('/statements/issue', [UserProfileController::class, 'issueStatement'])
    ->middleware('throttle:30,1');
