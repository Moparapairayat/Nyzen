<?php

namespace App\Providers;

use App\Contracts\FxRateProvider;
use App\Models\AirtimeTopup;
use App\Models\BillPayment;
use App\Models\DonationPayment;
use App\Models\EducationFeePayment;
use App\Models\GiftCardOrder;
use App\Models\Loan;
use App\Models\LoanInstallment;
use App\Models\LoanRepayment;
use App\Models\MfsTransfer;
use App\Models\MicrofinancePayment;
use App\Models\Transaction;
use App\Observers\FinancialAuditObserver;
use App\Observers\TransactionObserver;
use App\Services\Fx\WalletCurrencyFxRateProvider;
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
        Transaction::observe(TransactionObserver::class);
        Transaction::observe(FinancialAuditObserver::class);
        Loan::observe(FinancialAuditObserver::class);
        LoanInstallment::observe(FinancialAuditObserver::class);
        LoanRepayment::observe(FinancialAuditObserver::class);
        MfsTransfer::observe(FinancialAuditObserver::class);
        BillPayment::observe(FinancialAuditObserver::class);
        GiftCardOrder::observe(FinancialAuditObserver::class);
        AirtimeTopup::observe(FinancialAuditObserver::class);
        EducationFeePayment::observe(FinancialAuditObserver::class);
        MicrofinancePayment::observe(FinancialAuditObserver::class);
        DonationPayment::observe(FinancialAuditObserver::class);
    }
}
