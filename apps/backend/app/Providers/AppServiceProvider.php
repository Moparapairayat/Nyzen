<?php

namespace App\Providers;

use App\Contracts\FxRateProvider;
use App\Models\AirtimeTopup;
use App\Models\BillPayment;
use App\Models\EducationFeePayment;
use App\Models\MfsTransfer;
use App\Models\Transaction;
use App\Observers\FinancialAuditObserver;
use App\Observers\TransactionObserver;
use App\Services\Fx\WalletCurrencyFxRateProvider;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->bind(FxRateProvider::class, WalletCurrencyFxRateProvider::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        // Every link the server writes (emails, payment returns, callbacks) is https in production.
        if ($this->app->environment('production')) {
            URL::forceScheme('https');
        }

        Transaction::observe(TransactionObserver::class);
        Transaction::observe(FinancialAuditObserver::class);
        MfsTransfer::observe(FinancialAuditObserver::class);
        BillPayment::observe(FinancialAuditObserver::class);
        AirtimeTopup::observe(FinancialAuditObserver::class);
        EducationFeePayment::observe(FinancialAuditObserver::class);

        $this->configureRateLimits();
    }

    /**
     * How often each kind of request may come. Guessing a password, PIN or code is the
     * attack these stop, so those are limited both per network address and per account.
     */
    private function configureRateLimits(): void
    {
        // Signing in, codes and resets: slow per address, slower per account being tried.
        RateLimiter::for('auth', function (Request $request) {
            $who = strtolower(trim((string) (
                $request->input('email')
                ?? $request->input('username')
                ?? $request->input('mobile')
                ?? $request->input('login')
                ?? $request->input('challenge_id')
                ?? $request->input('reset_id')
                ?? ''
            )));

            return array_filter([
                Limit::perMinute(20)->by('auth-ip:'.$request->ip()),
                $who !== '' ? Limit::perMinutes(10, 10)->by('auth-id:'.sha1($who)) : null,
            ]);
        });

        // "Is this username free?" and similar: generous, but not enough to scrape accounts.
        // Guessing the current password from a signed-in phone: a few tries per account, then a wait.
        RateLimiter::for('password-change', fn (Request $request) => Limit::perMinutes(15, 5)
            ->by('pw-change:'.($request->user()?->getAuthIdentifier() ?? $request->ip())));

        RateLimiter::for('auth-lookup', fn (Request $request) => Limit::perMinute(40)->by('lookup:'.$request->ip()));

        // Providers calling back.
        RateLimiter::for('webhooks', fn (Request $request) => Limit::perMinute(120)->by('hook:'.$request->ip()));

        // Everything a signed-in person does.
        RateLimiter::for('api', fn (Request $request) => Limit::perMinute(120)
            ->by('user:'.($request->user()?->getAuthIdentifier() ?? $request->ip())));
    }
}
