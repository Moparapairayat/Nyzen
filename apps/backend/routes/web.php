<?php

use Illuminate\Support\Facades\Route;

// The API serves no pages; anyone opening its address lands on the website.
Route::get('/', fn () => redirect()->away(config('app.landing_url')));
