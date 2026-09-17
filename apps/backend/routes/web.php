<?php

use App\Http\Controllers\Admin\AdminManagerController;
use App\Http\Controllers\Admin\AuthController;
use App\Http\Controllers\Admin\BackofficeController;
use App\Http\Controllers\Admin\DashboardController;
use App\Http\Controllers\Admin\FinanceModuleController;
use App\Http\Controllers\Admin\KycController;
use App\Http\Controllers\Admin\RolePermissionController;
use App\Http\Controllers\Admin\TransactionController;
use App\Http\Controllers\Admin\UserController;
use App\Http\Controllers\Admin\WalletOpsController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::prefix('admin')->name('admin.')->group(function (): void {
    Route::middleware('admin.guest')->group(function (): void {
        Route::get('/login', [AuthController::class, 'showLoginForm'])->name('login');
        Route::post('/login', [AuthController::class, 'login'])->name('login.submit');
    });

    Route::middleware('admin')->group(function (): void {
        Route::get('/dashboard', [DashboardController::class, 'index'])->name('dashboard');
        Route::post('/logout', [AuthController::class, 'logout'])->name('logout');

        Route::get('/admins', [AdminManagerController::class, 'index'])->name('list');
        Route::patch('/admins/{user}/role', [AdminManagerController::class, 'updateRole'])->name('admins.role.update');
        Route::get('/roles', [RolePermissionController::class, 'index'])->name('role.list');

        Route::get('/users', [UserController::class, 'index'])->name('users.index');
        Route::get('/kyc', [KycController::class, 'index'])->name('kyc.index');
        Route::get('/transactions', [TransactionController::class, 'index'])->name('transactions.index');

        // Add money
        Route::get('/deposits', [WalletOpsController::class, 'addMoney'])->name('deposit.list');
        Route::get('/deposits/pending', fn (Request $request) => app(WalletOpsController::class)->addMoney($request, 'pending'))->name('deposit.pending');
        Route::get('/deposits/approved', fn (Request $request) => app(WalletOpsController::class)->addMoney($request, 'approved'))->name('deposit.approved');
        Route::get('/deposits/rejected', fn (Request $request) => app(WalletOpsController::class)->addMoney($request, 'rejected'))->name('deposit.rejected');
        Route::get('/deposits/successful', fn (Request $request) => app(WalletOpsController::class)->addMoney($request, 'successful'))->name('deposit.successful');
        Route::get('/deposits/initiated', fn (Request $request) => app(WalletOpsController::class)->addMoney($request, 'initiated'))->name('deposit.initiated');

        // Core wallet operations
        Route::get('/send-money/history', [WalletOpsController::class, 'sendMoneyHistory'])->name('send.money.history');
        Route::get('/request-money/history', [WalletOpsController::class, 'requestMoneyHistory'])->name('request.money.history');
        Route::get('/airtime/history', [WalletOpsController::class, 'airtimeHistory'])->name('airtime.history');
        Route::get('/cashin/history', [FinanceModuleController::class, 'cashInHistory'])->name('cashin.history');
        Route::get('/payments/history', [FinanceModuleController::class, 'paymentHistory'])->name('payment.history');

        // Utility bills
        Route::get('/utility-bills', [WalletOpsController::class, 'billHistory'])->name('utility.bill.all');
        Route::get('/utility-bills/processing', fn (Request $request) => app(WalletOpsController::class)->billHistory($request, 'processing'))->name('utility.bill.processing');
        Route::get('/utility-bills/approved', fn (Request $request) => app(WalletOpsController::class)->billHistory($request, 'approved'))->name('utility.bill.approved');
        Route::get('/utility-bills/refunded', fn (Request $request) => app(WalletOpsController::class)->billHistory($request, 'refunded'))->name('utility.bill.refunded');

        // Gift cards
        Route::get('/gift-cards/history', [WalletOpsController::class, 'giftCardHistory'])->name('gift.card.history');

        // Investment
        Route::get('/investments', [FinanceModuleController::class, 'investmentHistory'])->name('investment.history');
        Route::get('/investments/interest', [FinanceModuleController::class, 'investmentInterestHistory'])->name('investment.interest.history');
        Route::get('/investments/plans', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'investment',
            'plan',
            'Investment Plan',
            'Investment plans used by user app backend',
        ))->name('investment.plan.index');
        Route::get('/investments/time', [FinanceModuleController::class, 'investmentTime'])->name('investment.time.index');

        // Donation
        Route::get('/donations', [FinanceModuleController::class, 'donationHistory'])->name('donation.all');
        Route::get('/donations/charities', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'donation',
            'campaign',
            'Manage Charity',
            'Donation campaigns used by user app backend',
        ))->name('donation.charity.all');

        // Education fee
        Route::get('/education-fee', [FinanceModuleController::class, 'educationFee'])->name('education.fee.all');
        Route::get('/education-fee/pending', fn (Request $request) => app(FinanceModuleController::class)->educationFee($request, 'pending'))->name('education.fee.pending');
        Route::get('/education-fee/approved', fn (Request $request) => app(FinanceModuleController::class)->educationFee($request, 'approved'))->name('education.fee.approved');
        Route::get('/education-fee/rejected', fn (Request $request) => app(FinanceModuleController::class)->educationFee($request, 'rejected'))->name('education.fee.rejected');
        Route::get('/education-fee/institutes', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'education',
            'institution',
            'Manage Institution',
            'Education institutions used by user app backend',
        ))->name('education.institute.all');
        Route::get('/education-fee/categories', [FinanceModuleController::class, 'educationCategories'])->name('education.category.all');

        // Microfinance
        Route::get('/microfinance', [FinanceModuleController::class, 'microfinance'])->name('microfinance.all');
        Route::get('/microfinance/pending', fn (Request $request) => app(FinanceModuleController::class)->microfinance($request, 'pending'))->name('microfinance.pending');
        Route::get('/microfinance/approved', fn (Request $request) => app(FinanceModuleController::class)->microfinance($request, 'approved'))->name('microfinance.approved');
        Route::get('/microfinance/rejected', fn (Request $request) => app(FinanceModuleController::class)->microfinance($request, 'rejected'))->name('microfinance.rejected');
        Route::get('/microfinance/ngos', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'microfinance',
            'provider',
            'Manage NGO',
            'Microfinance provider catalog used by user app backend',
        ))->name('setting.microfinance.all');

        // Offers and charge/settings pages
        Route::get('/promotion/offers', [FinanceModuleController::class, 'paymentOffers'])->name('promotion.offer.index');
        Route::post('/promotion/offers', [FinanceModuleController::class, 'storePaymentOffer'])->name('promotion.offer.store');
        Route::patch('/promotion/offers/{offer}', [FinanceModuleController::class, 'updatePaymentOffer'])->name('promotion.offer.update');
        Route::delete('/promotion/offers/{offer}', [FinanceModuleController::class, 'deletePaymentOffer'])->name('promotion.offer.delete');
        Route::get('/settings/charges/send-money', fn () => app(FinanceModuleController::class)->moduleChargeSettings('send-money'))->name('send.money.charge.setting');
        Route::get('/settings/charges/cashin', fn () => app(FinanceModuleController::class)->moduleChargeSettings('cashin'))->name('cashin.charge.setting');
        Route::get('/settings/charges/payment', fn () => app(FinanceModuleController::class)->moduleChargeSettings('payment'))->name('payment.charge.setting');
        Route::get('/settings/charges/bank-transfer', fn () => app(FinanceModuleController::class)->moduleChargeSettings('bank-transfer'))->name('bank.transfer.charge.setting');
        Route::get('/settings/charges/education', fn () => app(FinanceModuleController::class)->moduleChargeSettings('education'))->name('education.fee.charge.setting');
        Route::get('/settings/charges/microfinance', fn () => app(FinanceModuleController::class)->moduleChargeSettings('microfinance'))->name('microfinance.charge.setting');
        Route::get('/settings/charges/utility-bill', fn () => app(FinanceModuleController::class)->moduleChargeSettings('utility-bill'))->name('utility.bill.charge.setting');

        // People modules (users/merchants)
        Route::get('/users/all', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'all'))->name('users.all');
        Route::get('/users/active', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'active'))->name('users.active');
        Route::get('/users/banned', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'banned'))->name('users.banned');
        Route::get('/users/deleted', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'deleted'))->name('users.deleted');
        Route::get('/users/email-unverified', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'email.unverified'))->name('users.email.unverified');
        Route::get('/users/mobile-unverified', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'mobile.unverified'))->name('users.mobile.unverified');
        Route::get('/users/kyc-pending', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'kyc.pending'))->name('users.kyc.pending');
        Route::get('/users/kyc-unverified', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'kyc.unverified'))->name('users.kyc.unverified');
        Route::get('/users/with-balance', fn (Request $request) => app(BackofficeController::class)->people($request, 'user', 'with.balance'))->name('users.with.balance');
        Route::get('/users/notifications', fn (Request $request) => app(BackofficeController::class)->peopleNotifications($request, 'user'))->name('users.notification.all');

        Route::get('/merchants/all', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'all'))->name('merchants.all');
        Route::get('/merchants/active', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'active'))->name('merchants.active');
        Route::get('/merchants/banned', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'banned'))->name('merchants.banned');
        Route::get('/merchants/deleted', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'deleted'))->name('merchants.deleted');
        Route::get('/merchants/email-unverified', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'email.unverified'))->name('merchants.email.unverified');
        Route::get('/merchants/mobile-unverified', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'mobile.unverified'))->name('merchants.mobile.unverified');
        Route::get('/merchants/kyc-pending', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'kyc.pending'))->name('merchants.kyc.pending');
        Route::get('/merchants/kyc-unverified', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'kyc.unverified'))->name('merchants.kyc.unverified');
        Route::get('/merchants/with-balance', fn (Request $request) => app(BackofficeController::class)->people($request, 'merchant', 'with.balance'))->name('merchants.with.balance');
        Route::get('/merchants/notifications', fn (Request $request) => app(BackofficeController::class)->peopleNotifications($request, 'merchant'))->name('merchants.notification.all');

        // Bank transfer and withdrawals
        Route::get('/bank-transfer', fn (Request $request) => app(BackofficeController::class)->bankTransfers($request, 'all'))->name('bank.transfer.all');
        Route::get('/bank-transfer/pending', fn (Request $request) => app(BackofficeController::class)->bankTransfers($request, 'pending'))->name('bank.transfer.pending');
        Route::get('/bank-transfer/approved', fn (Request $request) => app(BackofficeController::class)->bankTransfers($request, 'approved'))->name('bank.transfer.approved');
        Route::get('/bank-transfer/rejected', fn (Request $request) => app(BackofficeController::class)->bankTransfers($request, 'rejected'))->name('bank.transfer.rejected');

        Route::get('/withdrawals/users', fn (Request $request) => app(BackofficeController::class)->withdrawals($request, 'user', 'all'))->name('withdraw.data.all');
        Route::get('/withdrawals/users/pending', fn (Request $request) => app(BackofficeController::class)->withdrawals($request, 'user', 'pending'))->name('withdraw.data.pending');
        Route::get('/withdrawals/users/approved', fn (Request $request) => app(BackofficeController::class)->withdrawals($request, 'user', 'approved'))->name('withdraw.data.approved');
        Route::get('/withdrawals/users/rejected', fn (Request $request) => app(BackofficeController::class)->withdrawals($request, 'user', 'rejected'))->name('withdraw.data.rejected');

        Route::get('/withdrawals/merchants', fn (Request $request) => app(BackofficeController::class)->withdrawals($request, 'merchant', 'all'))->name('withdraw.merchant.data.all');
        Route::get('/withdrawals/merchants/pending', fn (Request $request) => app(BackofficeController::class)->withdrawals($request, 'merchant', 'pending'))->name('withdraw.merchant.data.pending');
        Route::get('/withdrawals/merchants/approved', fn (Request $request) => app(BackofficeController::class)->withdrawals($request, 'merchant', 'approved'))->name('withdraw.merchant.data.approved');
        Route::get('/withdrawals/merchants/rejected', fn (Request $request) => app(BackofficeController::class)->withdrawals($request, 'merchant', 'rejected'))->name('withdraw.merchant.data.rejected');

        // Support tickets
        Route::get('/tickets/users', fn (Request $request) => app(BackofficeController::class)->tickets($request, 'user', 'all'))->name('ticket.user.index');
        Route::get('/tickets/users/pending', fn (Request $request) => app(BackofficeController::class)->tickets($request, 'user', 'pending'))->name('ticket.user.pending');
        Route::get('/tickets/users/answered', fn (Request $request) => app(BackofficeController::class)->tickets($request, 'user', 'answered'))->name('ticket.user.answered');
        Route::get('/tickets/users/closed', fn (Request $request) => app(BackofficeController::class)->tickets($request, 'user', 'closed'))->name('ticket.user.closed');

        Route::get('/tickets/merchants', fn (Request $request) => app(BackofficeController::class)->tickets($request, 'merchant', 'all'))->name('ticket.merchant.index');
        Route::get('/tickets/merchants/pending', fn (Request $request) => app(BackofficeController::class)->tickets($request, 'merchant', 'pending'))->name('ticket.merchant.pending');
        Route::get('/tickets/merchants/answered', fn (Request $request) => app(BackofficeController::class)->tickets($request, 'merchant', 'answered'))->name('ticket.merchant.answered');
        Route::get('/tickets/merchants/closed', fn (Request $request) => app(BackofficeController::class)->tickets($request, 'merchant', 'closed'))->name('ticket.merchant.closed');

        // Reports
        Route::get('/reports/transactions', fn (Request $request) => app(BackofficeController::class)->reportTransactions($request, 'all'))->name('report.transaction');
        Route::get('/reports/transactions/users', fn (Request $request) => app(BackofficeController::class)->reportTransactions($request, 'user'))->name('report.user.transaction');
        Route::get('/reports/transactions/merchants', fn (Request $request) => app(BackofficeController::class)->reportTransactions($request, 'merchant'))->name('report.merchant.transaction');

        Route::get('/reports/notifications', fn (Request $request) => app(BackofficeController::class)->reportNotifications($request, 'all'))->name('report.notification.history');
        Route::get('/reports/notifications/users', fn (Request $request) => app(BackofficeController::class)->reportNotifications($request, 'user'))->name('report.user.notification.history');
        Route::get('/reports/notifications/merchants', fn (Request $request) => app(BackofficeController::class)->reportNotifications($request, 'merchant'))->name('report.merchant.notification.history');
        Route::get('/reports/login-history', [BackofficeController::class, 'loginHistory'])->name('report.login.history');

        // Card admin
        Route::get('/virtual-cards', [BackofficeController::class, 'virtualCards'])->name('virtual.card.list');
        Route::get('/virtual-cards/provider', [BackofficeController::class, 'virtualCardProvider'])->name('virtual.card.provider.configuration');
        Route::get('/virtual-cards/settings', fn () => app(BackofficeController::class)->settingPage('virtual-card-charge'))->name('virtual.card.charge.and.other.setting');

        // Reference lists
        Route::get('/airtime/countries', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'airtime',
            'country',
            'Airtime Countries',
            'Airtime supported countries used by user app backend',
        ))->name('airtime.countries');
        Route::get('/airtime/operators', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'airtime',
            'operator',
            'Airtime Operators',
            'Airtime operator catalog used by user app backend',
        ))->name('airtime.operators');
        Route::get('/mfs/providers', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'mfs',
            'provider',
            'MFS Providers',
            'MFS provider catalog used by user app backend',
        ))->name('mfs.provider.index');
        Route::get('/remittance/corridors', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'remittance',
            'corridor',
            'Remittance Corridors',
            'Remittance corridor catalog used by user app backend',
        ))->name('remittance.corridor.index');
        Route::get('/loan/offers', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'loan',
            'offer',
            'Loan Offers',
            'Loan offer catalog used by user app backend',
        ))->name('loan.offer.index');
        Route::get('/savings/plans', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'savings',
            'plan',
            'Savings Plans',
            'Savings plan catalog used by user app backend',
        ))->name('savings.plan.index');
        Route::post('/catalog/{module}/{category}', [BackofficeController::class, 'storeServiceCatalog'])
            ->where(['module' => '[a-z0-9_-]+', 'category' => '[a-z0-9_-]+'])
            ->name('catalog.store');
        Route::patch('/catalog/items/{item}', [BackofficeController::class, 'updateServiceCatalog'])->name('catalog.update');
        Route::delete('/catalog/items/{item}', [BackofficeController::class, 'deleteServiceCatalog'])->name('catalog.delete');
        Route::get('/gift-card/countries', fn (Request $request) => app(BackofficeController::class)->countriesList($request, 'Manage Countries', 'Gift card supported countries'))->name('gift.card.countries');
        Route::get('/utility-bill/countries', fn (Request $request) => app(BackofficeController::class)->countriesList($request, 'Manage Countries', 'Utility bill countries'))->name('utility.bill.company.countries');
        Route::get('/bill/categories', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'bill_pay',
            'category',
            'Manage Categories',
            'Utility bill categories used by user app backend',
        ))->name('bill.category.all');
        Route::get('/gift-card/categories', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'gift_card',
            'category',
            'Manage Categories',
            'Gift card categories used by user app backend',
        ))->name('gift.card.category.all');
        Route::get('/banners', [BackofficeController::class, 'bannerList'])->name('banner.all');
        Route::post('/banners', [BackofficeController::class, 'storeBanner'])->name('banner.store');
        Route::patch('/banners/{index}', [BackofficeController::class, 'updateBanner'])->name('banner.update');
        Route::delete('/banners/{index}', [BackofficeController::class, 'deleteBanner'])->name('banner.delete');

        // Settings and system
        Route::get('/settings/api', [BackofficeController::class, 'apiSetting'])->name('api.setting');
        Route::patch('/settings/api', [BackofficeController::class, 'updateApiSetting'])->name('api.setting.update');
        Route::get('/settings/module', [BackofficeController::class, 'moduleSetting'])->name('module.setting');
        Route::patch('/settings/module', [BackofficeController::class, 'updateModuleSetting'])->name('module.setting.update');
        Route::get('/settings/kyc', [BackofficeController::class, 'kycType'])->name('kyc.type');
        Route::get('/settings/language', [BackofficeController::class, 'languageManage'])->name('language.manage');
        Route::get('/settings/operating-countries', [BackofficeController::class, 'operatingCountries'])->name('operating.country.index');
        Route::patch('/settings/countries/{country}', [BackofficeController::class, 'updateCountry'])->name('country.update');
        Route::get('/settings/general', fn () => app(BackofficeController::class)->settingPage('general'))->name('setting.general');
        Route::get('/settings/brand', fn () => app(BackofficeController::class)->settingPage('brand'))->name('setting.brand');
        Route::get('/settings/system', fn () => app(BackofficeController::class)->settingPage('system'))->name('setting.system.configuration');
        Route::get('/settings/cookie', fn () => app(BackofficeController::class)->settingPage('cookie'))->name('setting.cookie');
        Route::get('/settings/custom-css', fn () => app(BackofficeController::class)->settingPage('custom-css'))->name('setting.custom.css');
        Route::get('/settings/notification/email', fn () => app(BackofficeController::class)->settingPage('notification-email'))->name('setting.notification.email');
        Route::get('/settings/notification/global-email', fn () => app(BackofficeController::class)->settingPage('notification-global-email'))->name('setting.notification.global.email');
        Route::get('/settings/notification/push', fn () => app(BackofficeController::class)->settingPage('notification-push'))->name('setting.notification.push');
        Route::get('/settings/notification/sms', fn () => app(BackofficeController::class)->settingPage('notification-sms'))->name('setting.notification.sms');
        Route::get('/settings/notification/templates', fn () => app(BackofficeController::class)->settingPage('notification-templates'))->name('setting.notification.templates');
        Route::get('/settings/qr-code', fn () => app(BackofficeController::class)->settingPage('qr-code'))->name('setting.qr.code');
        Route::get('/settings/robots', fn () => app(BackofficeController::class)->settingPage('robot'))->name('setting.robot');
        Route::get('/settings/sitemap', fn () => app(BackofficeController::class)->settingPage('sitemap'))->name('setting.sitemap');
        Route::get('/settings/seo', fn () => app(BackofficeController::class)->settingPage('seo'))->name('seo');
        Route::get('/settings/maintenance', fn () => app(BackofficeController::class)->settingPage('maintenance'))->name('maintenance.mode');
        Route::get('/settings/extensions', fn () => app(BackofficeController::class)->settingPage('extensions'))->name('extensions.index');
        Route::get('/settings/frontend-sections', fn () => app(BackofficeController::class)->settingPage('frontend-sections'))->name('frontend.index');
        Route::get('/settings/frontend-pages', fn () => app(BackofficeController::class)->settingPage('frontend-pages'))->name('frontend.manage.pages');
        Route::get('/settings/payment-gateway', fn () => app(BackofficeController::class)->settingPage('gateway-automatic'))->name('gateway.automatic.index');
        Route::get('/settings/cron', fn () => app(BackofficeController::class)->settingPage('cron'))->name('cron.index');
        Route::get('/settings/banks', fn (Request $request) => app(BackofficeController::class)->serviceCatalogManage(
            $request,
            'banking',
            'bank',
            'Manage Bank',
            'Bank transfer bank catalog used by user app backend',
        ))->name('setting.bank.transfer.all');

        // System
        Route::get('/subscribers', [BackofficeController::class, 'subscribers'])->name('subscriber.index');
        Route::get('/system/info', [BackofficeController::class, 'systemInfo'])->name('system.info');
    });
});
