<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

Schedule::command('kyc:reconcile --limit=250')->everyMinute();
Schedule::command('kyc:prune')->dailyAt('03:15');
Schedule::command('fx:sync')->dailyAt('01:10');
Schedule::command('geoip:update')->weekly();
// Expired sessions stay 30 days, as long as their refresh token can still renew them, then go.
Schedule::command('sanctum:prune-expired --hours=720')->daily();
Schedule::command('bank-accounts:charge-monthly-fees --limit=250')->dailyAt('02:10');
Schedule::command('transactions:reconcile-operational --limit=500')->dailyAt('02:45');
Schedule::command('statements:send-monthly --limit=500')->monthlyOn(1, '04:00');
Schedule::command('mfs:alert-overdue')->everyFiveMinutes();
Schedule::command('usdt:reconcile')->dailyAt('06:00');
Schedule::command('cards:sync-pending')->everyFiveMinutes()->withoutOverlapping();
Schedule::command('cards:reconcile')->hourly()->withoutOverlapping();
Schedule::command('admin:daily-report')->dailyAt('08:00')->timezone('Asia/Dhaka');
// USDT deposits are credited even when ZiiroPay's webhook never arrives.
Schedule::command('usdt:sync recent')->everyTwoMinutes()->withoutOverlapping();
Schedule::command('usdt:sync active')->hourly()->withoutOverlapping();
Schedule::command('usdt:sync all --limit=5000')->dailyAt('03:30')->withoutOverlapping();
// USDT sends are finished even when ZiiroPay's webhook never arrives.
Schedule::command('usdt:sends')->everyTwoMinutes()->withoutOverlapping();
// NyZen's part of the USDT sub-accounts goes to the main account, which pays for cards.
Schedule::command('usdt:sweep')->hourly()->withoutOverlapping();
