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
Schedule::command('bank-accounts:charge-monthly-fees --limit=250')->dailyAt('02:10');
Schedule::command('loans:process-installments --limit=250')->dailyAt('02:20');
Schedule::command('investments:process-lifecycle --limit=250')->dailyAt('02:30');
Schedule::command('savings:process-lifecycle --limit=250')->dailyAt('02:35');
Schedule::command('transactions:reconcile-operational --limit=500')->dailyAt('02:45');
Schedule::command('statements:send-monthly --limit=500')->monthlyOn(1, '04:00');
Schedule::command('remittances:process-manual --limit=250')->everyFiveMinutes();
Schedule::command('microfinance:process-manual --limit=250')->everyFiveMinutes();
Schedule::command('mfs:process-manual --limit=250')->everyFiveMinutes();
