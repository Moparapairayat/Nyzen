<?php

use App\Http\Controllers\Api\AppConfigController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AuthLegacyController;
use App\Http\Controllers\Api\BankingController;
use App\Http\Controllers\Api\BenefitsController;
use App\Http\Controllers\Api\CountryController;
use App\Http\Controllers\Api\CryptoController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\GiftCardController;
use App\Http\Controllers\Api\InvestmentController;
use App\Http\Controllers\Api\KycController;
use App\Http\Controllers\Api\QrCodeController;
use App\Http\Controllers\Api\SavingsController;
use App\Http\Controllers\Api\ServiceModuleController;
use App\Http\Controllers\Api\SupportTicketController;
use App\Http\Controllers\Api\TransactionController;
use App\Http\Controllers\Api\UserProfileController;
use App\Http\Controllers\Api\VirtualCardController;
use App\Http\Controllers\Api\WalletController;
use App\Http\Controllers\Api\WalletFeatureController;
use App\Http\Controllers\Api\WalletFundingController;
use App\Services\DiditService;
use Illuminate\Support\Facades\Route;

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
    Route::get('/general-setting', [AppConfigController::class, 'generalSetting']);
    Route::get('/policies', [AppConfigController::class, 'policies']);
    Route::get('/faq', [AppConfigController::class, 'faq']);
    Route::get('/module-setting', [AppConfigController::class, 'moduleSetting']);
    Route::get('/language/{key}', [AppConfigController::class, 'language']);
    Route::get('/limit-charge', [AppConfigController::class, 'limitCharge']);

    Route::get('/countries', [CountryController::class, 'index']);
    Route::get('/get-countries', [CountryController::class, 'index']);

    Route::post('/auth/username/check', [AuthController::class, 'checkUsername']);
    Route::get('/auth/username/policy', [AuthController::class, 'usernamePolicy']);
    Route::post('/auth/mobile/check', [AuthController::class, 'checkMobile']);
    Route::get('/auth/pin/policy', [AuthController::class, 'pinPolicy']);
    Route::post('/auth/email/check', [AuthController::class, 'checkEmail']);
    Route::post('/auth/register/draft/status', [AuthController::class, 'registerDraftStatus']);
    Route::post('/auth/register/draft/reset', [AuthController::class, 'registerDraftReset']);
    Route::post('/auth/register/draft/update', [AuthController::class, 'updateRegisterDraft']);
    Route::post('/auth/register/otp/start', [AuthController::class, 'registerOtpStart']);
    Route::post('/auth/register/otp/verify', [AuthController::class, 'registerOtpVerify']);
    Route::post('/auth/password/reset/start', [AuthController::class, 'passwordResetStart']);
    Route::post('/auth/password/reset/verify', [AuthController::class, 'passwordResetVerify']);
    Route::post('/auth/password/reset/confirm', [AuthController::class, 'passwordResetConfirm']);
    Route::post('/auth/pin/reset/start', [AuthController::class, 'pinResetStart']);
    Route::post('/auth/pin/reset/verify', [AuthController::class, 'pinResetVerify']);
    Route::post('/auth/pin/reset/confirm', [AuthController::class, 'pinResetConfirm']);
    Route::post('/auth/login/start', [AuthLegacyController::class, 'loginStart']);
    Route::post('/auth/login/verify-email-otp', [AuthLegacyController::class, 'loginVerifyEmailOtp']);
    Route::post('/auth/login/resend-email-otp', [AuthLegacyController::class, 'loginResendEmailOtp']);
    Route::post('/auth/login/verify-pin', [AuthLegacyController::class, 'loginVerifyPin']);
    Route::post('/auth/refresh', [AuthLegacyController::class, 'refreshSession']);
    Route::post('/auth/authentication', [AuthLegacyController::class, 'authentication']);
    Route::post('/auth/verify-otp', [AuthLegacyController::class, 'verifyOtp']);
    Route::post('/auth/check-token', [AuthLegacyController::class, 'checkToken']);

    Route::post('/auth/register', [AuthController::class, 'register']);
    Route::post('/auth/login', [AuthController::class, 'login']);

    Route::post('/kyc/didit/webhook', [KycController::class, 'diditWebhook']);
    Route::get('/kyc/didit/callback', [KycController::class, 'diditCallback']);
    Route::get('/wallet/add-money/bkash/callback', [WalletFundingController::class, 'bkashAddMoneyCallback'])
        ->name('wallet.add-money.bkash.callback');
    Route::get('/wallet/add-money/bkash/return', [WalletFundingController::class, 'bkashAddMoneyReturn'])
        ->name('wallet.add-money.bkash.return');
    Route::get('/wallet/add-money/dodo/return', [WalletFundingController::class, 'dodoAddMoneyReturn'])
        ->name('wallet.add-money.dodo.return');
    Route::post('/wallet/add-money/dodo/webhook', [WalletFundingController::class, 'dodoAddMoneyWebhook']);
    Route::post('/wallet/add-money/webhook', [WalletFundingController::class, 'addMoneyWebhook']);

    Route::middleware(['auth:sanctum', 'module.guard', 'idempotency'])->group(function (): void {
        Route::get('/auth/me', [AuthController::class, 'me']);
        Route::post('/auth/logout', [AuthController::class, 'logout']);
        Route::get('/auth/security/status', [AuthLegacyController::class, 'securityStatus']);
        Route::post('/auth/security/change-password', [AuthLegacyController::class, 'securityChangePassword']);
        Route::post('/auth/security/change-pin', [AuthLegacyController::class, 'securityChangePin']);
        Route::post('/auth/security/biometric', [AuthLegacyController::class, 'securityBiometric']);
        Route::post('/auth/security/two-factor', [AuthLegacyController::class, 'securityTwoFactor']);

        Route::get('/user-info', [UserProfileController::class, 'userInfo']);
        Route::post('/profile-setting', [UserProfileController::class, 'profileSetting']);
        Route::post('/profile/avatar', [UserProfileController::class, 'uploadAvatar']);
        Route::post('/change-password', [UserProfileController::class, 'changePassword']);
        Route::post('/user-data-submit', [UserProfileController::class, 'userDataSubmit']);
        Route::get('/offers/list', [UserProfileController::class, 'offersList']);
        Route::get('/notification/settings', [UserProfileController::class, 'notificationSettings']);
        Route::post('/notification/settings', [UserProfileController::class, 'updateNotificationSettings']);
        Route::get('/push-notifications', [UserProfileController::class, 'notifications']);
        Route::post('/push-notifications/read/{id}', [UserProfileController::class, 'notificationRead']);
        Route::post('/push-notifications/read-all', [UserProfileController::class, 'notificationReadAll']);
        Route::get('/statements', [UserProfileController::class, 'statements']);
        Route::get('/statements/preferences', [UserProfileController::class, 'statementPreferences']);
        Route::post('/statements/preferences', [UserProfileController::class, 'updateStatementPreferences']);
        Route::post('/statements/email', [UserProfileController::class, 'emailStatement']);
        Route::post('/delete-account', [UserProfileController::class, 'deleteAccount']);
        Route::post('/user/exist', [UserProfileController::class, 'checkUser']);
        Route::post('/merchant/exist', [UserProfileController::class, 'checkMerchant']);
        Route::post('/add-device-token', [UserProfileController::class, 'addDeviceToken']);
        Route::get('/profile/active-devices', [UserProfileController::class, 'activeDevices']);
        Route::post('/profile/active-devices/{id}/revoke', [UserProfileController::class, 'revokeDevice']);
        Route::post('/profile/active-devices/revoke-all', [UserProfileController::class, 'revokeAllDevices']);
        Route::get('/profile/preferences/app', [UserProfileController::class, 'appPreferences']);
        Route::post('/profile/preferences/app', [UserProfileController::class, 'updateAppPreferences']);
        Route::get('/profile/preferences/privacy', [UserProfileController::class, 'privacySettings']);
        Route::post('/profile/preferences/privacy', [UserProfileController::class, 'updatePrivacySettings']);
        Route::post('/profile/preferences/privacy/data-export', [UserProfileController::class, 'requestPrivacyDataExport']);

        Route::get('/dashboard', [DashboardController::class, 'show']);
        Route::get('/wallet/summary', [DashboardController::class, 'walletSummary']);

        Route::get('/wallet', [WalletController::class, 'show']);
        Route::post('/wallet/top-up', [WalletController::class, 'topUp']);
        Route::post('/wallet/withdraw', [WalletController::class, 'withdraw']);

        Route::get('/crypto/overview', [CryptoController::class, 'overview']);
        Route::get('/crypto/assets/{symbol}', [CryptoController::class, 'asset']);
        Route::get('/crypto/receive', [CryptoController::class, 'receive']);
        Route::get('/crypto/history', [CryptoController::class, 'history']);
        Route::post('/crypto/buy/quote', [CryptoController::class, 'buyQuote']);
        Route::post('/crypto/buy', [CryptoController::class, 'buy']);
        Route::post('/crypto/sell/quote', [CryptoController::class, 'sellQuote']);
        Route::post('/crypto/sell', [CryptoController::class, 'sell']);
        Route::post('/crypto/send/quote', [CryptoController::class, 'sendQuote']);
        Route::post('/crypto/send', [CryptoController::class, 'send']);

        Route::get('/wallet/transactions', [WalletFeatureController::class, 'transactions']);
        Route::get('/wallet/transactions/{reference}', [WalletFeatureController::class, 'transactionDetails']);
        Route::get('/wallet/transactions/{reference}/status', [WalletFeatureController::class, 'transactionStatus']);
        Route::get('/wallet/transactions/{reference}/receipt', [WalletFeatureController::class, 'transactionReceipt']);
        Route::get('/wallet/recipient/resolve', [WalletFeatureController::class, 'recipientResolve']);
        Route::get('/wallet/recipient/recent', [WalletFeatureController::class, 'recipientRecent']);
        Route::get('/wallet/recipient/favorites', [WalletFeatureController::class, 'recipientFavorites']);
        Route::post('/wallet/recipient/favorite', [WalletFeatureController::class, 'recipientFavorite']);
        Route::get('/wallet/transfer/preview', [WalletFeatureController::class, 'transferPreview']);
        Route::get('/wallet/transfer/history', [WalletFeatureController::class, 'transferHistory']);
        Route::post('/wallet/transfer', [WalletFeatureController::class, 'transfer']);
        Route::post('/wallet/dev/fund', [WalletFeatureController::class, 'devFund']);

        Route::get('/wallet/add-money/methods', [WalletFundingController::class, 'addMoneyMethods']);
        Route::post('/wallet/add-money/intent', [WalletFundingController::class, 'addMoneyIntent']);
        Route::get('/wallet/add-money/intent/{intentId}', [WalletFundingController::class, 'addMoneyIntentStatus']);
        Route::post('/wallet/add-money/intent/{intentId}/confirm', [WalletFundingController::class, 'addMoneyConfirm']);
        Route::get('/wallet/add-money/history', [WalletFundingController::class, 'addMoneyHistory']);
        Route::post('/wallet/payment/create', [WalletFundingController::class, 'paymentCreate']);
        Route::get('/wallet/payment/history', [WalletFundingController::class, 'paymentHistory']);
        Route::get('/wallet/bill-pay/create', [WalletFundingController::class, 'billPayCatalog']);
        Route::get('/wallet/bill-pay/preview', [WalletFundingController::class, 'billPayPreview']);
        Route::post('/wallet/bill-pay/create', [WalletFundingController::class, 'billPayCreate']);
        Route::get('/wallet/bill-pay/history', [WalletFundingController::class, 'billPayHistory']);
        Route::post('/wallet/request-money/create', [WalletFundingController::class, 'requestMoneyCreate']);
        Route::get('/wallet/request-money/history', [WalletFundingController::class, 'requestMoneyHistory']);
        Route::get('/wallet/request-money/received-history', [WalletFundingController::class, 'requestMoneyReceivedHistory']);
        Route::post('/wallet/request-money/{requestId}/respond', [WalletFundingController::class, 'requestMoneyRespond']);

        Route::get('/qr-code', [QrCodeController::class, 'show']);
        Route::post('/qr-code/scan', [QrCodeController::class, 'scan']);
        Route::post('/qr-code/download', [QrCodeController::class, 'download']);
        Route::post('/qr-code/remove', [QrCodeController::class, 'remove']);

        Route::get('/transactions', [TransactionController::class, 'index']);
        Route::post('/transactions', [TransactionController::class, 'store']);
        Route::get('/transactions/{transaction}', [TransactionController::class, 'show']);

        Route::get('/benefits/offers', [BenefitsController::class, 'offers']);
        Route::get('/benefits/offers/{offer}', [BenefitsController::class, 'showOffer']);
        Route::post('/benefits/offers/{offer}/preview', [BenefitsController::class, 'previewOffer']);
        Route::post('/benefits/offers/{offer}/save', [BenefitsController::class, 'saveOffer']);
        Route::delete('/benefits/offers/{offer}/save', [BenefitsController::class, 'unsaveOffer']);
        Route::post('/benefits/offers/{offer}/claim', [BenefitsController::class, 'claimOffer']);
        Route::get('/benefits/coupons', [BenefitsController::class, 'coupons']);
        Route::get('/benefits/coupons/{coupon}', [BenefitsController::class, 'showCoupon']);
        Route::post('/benefits/coupons/{coupon}/save', [BenefitsController::class, 'saveCoupon']);
        Route::delete('/benefits/coupons/{coupon}/save', [BenefitsController::class, 'unsaveCoupon']);
        Route::post('/benefits/coupons/{couponId}/apply', [BenefitsController::class, 'applyCoupon']);
        Route::get('/benefits/rewards/overview', [BenefitsController::class, 'rewardsOverview']);
        Route::get('/benefits/rewards/history', [BenefitsController::class, 'rewardsHistory']);
        Route::get('/benefits/rewards/redeem', [BenefitsController::class, 'rewardsRedeemCatalog']);
        Route::post('/benefits/rewards/redeem', [BenefitsController::class, 'rewardsRedeemSubmit']);
        Route::get('/benefits/rewards/earn', [BenefitsController::class, 'rewardsEarn']);

        Route::get('/bank-transfer/create', [BankingController::class, 'create']);
        Route::get('/bank-transfer/preview', [BankingController::class, 'preview']);
        Route::post('/bank-transfer/store', [BankingController::class, 'store']);
        Route::get('/bank-transfer/history', [BankingController::class, 'history']);
        Route::get('/bank-transfer/details/{id}', [BankingController::class, 'details']);
        Route::get('/bank-transfer/account', [BankingController::class, 'accountIndex']);
        Route::post('/bank-transfer/account', [BankingController::class, 'accountStore']);
        Route::get('/bank-transfer/account-details/{id}', [BankingController::class, 'accountDetails']);
        Route::post('/bank-transfer/account/{id}/default', [BankingController::class, 'accountSetDefault']);
        Route::post('/bank-transfer/account/{id}/pay-due', [BankingController::class, 'accountPayDue']);
        Route::get('/bank-transfer/beneficiaries', [BankingController::class, 'beneficiariesIndex']);
        Route::post('/bank-transfer/beneficiaries', [BankingController::class, 'beneficiariesStore']);
        Route::delete('/bank-transfer/beneficiaries/{id}', [BankingController::class, 'beneficiaryDelete']);

        Route::get('/airtime/countries', [ServiceModuleController::class, 'airtimeCountries']);
        Route::get('/airtime/operators-by-country/{countryCode}', [ServiceModuleController::class, 'airtimeOperatorsByCountry']);
        Route::get('/airtime/operator-detect', [ServiceModuleController::class, 'airtimeDetectOperator']);
        Route::get('/airtime/verify-receipt', [ServiceModuleController::class, 'airtimeVerifyReceipt']);
        Route::post('/airtime/store', [ServiceModuleController::class, 'airtimeStore']);
        Route::get('/airtime/history', [ServiceModuleController::class, 'airtimeHistory']);

        Route::get('/mfs/create', [ServiceModuleController::class, 'mfsCreate']);
        Route::get('/mfs/preview', [ServiceModuleController::class, 'mfsPreview']);
        Route::post('/mfs/store', [ServiceModuleController::class, 'mfsStore']);
        Route::get('/mfs/history', [ServiceModuleController::class, 'mfsHistory']);
        Route::get('/mfs/details/{id}', [ServiceModuleController::class, 'mfsDetails']);

        Route::get('/microfinance/create', [ServiceModuleController::class, 'microfinanceCreate']);
        Route::get('/microfinance/preview', [ServiceModuleController::class, 'microfinancePreview']);
        Route::post('/microfinance/store', [ServiceModuleController::class, 'microfinanceStore']);
        Route::get('/microfinance/history', [ServiceModuleController::class, 'microfinanceHistory']);
        Route::get('/microfinance/details/{id}', [ServiceModuleController::class, 'microfinanceDetails']);

        Route::get('/education-fee/create', [ServiceModuleController::class, 'educationCreate']);
        Route::get('/education-fee/preview', [ServiceModuleController::class, 'educationPreview']);
        Route::post('/education-fee/store', [ServiceModuleController::class, 'educationStore']);
        Route::get('/education-fee/history', [ServiceModuleController::class, 'educationHistory']);
        Route::get('/education-fee/details/{id}', [ServiceModuleController::class, 'educationDetails']);

        Route::get('/donation/create', [ServiceModuleController::class, 'donationCreate']);
        Route::get('/donation/preview', [ServiceModuleController::class, 'donationPreview']);
        Route::post('/donation/store', [ServiceModuleController::class, 'donationStore']);
        Route::get('/donation/history', [ServiceModuleController::class, 'donationHistory']);
        Route::get('/donation/details/{id}', [ServiceModuleController::class, 'donationDetails']);

        Route::get('/remittance/create', [ServiceModuleController::class, 'remittanceCreate']);
        Route::get('/remittance/preview', [ServiceModuleController::class, 'remittancePreview']);
        Route::post('/remittance/store', [ServiceModuleController::class, 'remittanceStore']);
        Route::get('/remittance/history', [ServiceModuleController::class, 'remittanceHistory']);
        Route::get('/remittance/details/{id}', [ServiceModuleController::class, 'remittanceDetails']);
        Route::get('/remittance/beneficiaries', [ServiceModuleController::class, 'remittanceBeneficiaries']);
        Route::post('/remittance/beneficiaries', [ServiceModuleController::class, 'remittanceBeneficiaryStore']);
        Route::post('/remittance/beneficiaries/{id}', [ServiceModuleController::class, 'remittanceBeneficiaryUpdate']);
        Route::delete('/remittance/beneficiaries/{id}', [ServiceModuleController::class, 'remittanceBeneficiaryDelete']);

        Route::get('/loan/eligibility', [ServiceModuleController::class, 'loanEligibility']);
        Route::get('/loan/offers', [ServiceModuleController::class, 'loanOffers']);
        Route::post('/loan/apply', [ServiceModuleController::class, 'loanApply']);
        Route::post('/loan/repay', [ServiceModuleController::class, 'loanRepay']);
        Route::get('/loan/history', [ServiceModuleController::class, 'loanHistory']);
        Route::get('/loan/details/{id}', [ServiceModuleController::class, 'loanDetails']);

        Route::get('/savings/create', [SavingsController::class, 'create']);
        Route::post('/savings/calculate', [SavingsController::class, 'calculate']);
        Route::post('/savings/preview', [SavingsController::class, 'preview']);
        Route::post('/savings/store', [SavingsController::class, 'store']);
        Route::post('/savings/pay-due/preview', [SavingsController::class, 'duePreview']);
        Route::post('/savings/pay-due', [SavingsController::class, 'payDue']);
        Route::get('/savings/history', [SavingsController::class, 'history']);
        Route::get('/savings/details/{id}', [SavingsController::class, 'details']);

        Route::get('/investment/plan', [InvestmentController::class, 'plan']);
        Route::get('/investment/overview', [InvestmentController::class, 'overview']);
        Route::post('/investment/preview', [InvestmentController::class, 'preview']);
        Route::post('/investment/store', [InvestmentController::class, 'store']);
        Route::post('/investment/redeem/preview', [InvestmentController::class, 'redeemPreview']);
        Route::post('/investment/redeem', [InvestmentController::class, 'redeem']);
        Route::post('/investment/cancel/preview', [InvestmentController::class, 'cancelPreview']);
        Route::post('/investment/cancel', [InvestmentController::class, 'cancel']);
        Route::get('/investment/show/{id}', [InvestmentController::class, 'show']);
        Route::get('/investment/details/{id}', [InvestmentController::class, 'details']);
        Route::get('/investment/history', [InvestmentController::class, 'history']);

        Route::get('/gift-card/create', [GiftCardController::class, 'create']);
        Route::get('/gift-card/preview', [GiftCardController::class, 'preview']);
        Route::post('/gift-card/purchase/{id}', [GiftCardController::class, 'purchase']);
        Route::get('/gift-card/history', [GiftCardController::class, 'history']);
        Route::get('/gift-card/details/{id}', [GiftCardController::class, 'details']);
        Route::get('/gift-card/pdf/{id}', [GiftCardController::class, 'pdf']);

        Route::get('/ticket', [SupportTicketController::class, 'index']);
        Route::post('/ticket/create', [SupportTicketController::class, 'store']);
        Route::get('/ticket/view/{id}', [SupportTicketController::class, 'view']);
        Route::post('/ticket/reply/{id}', [SupportTicketController::class, 'reply']);
        Route::post('/ticket/close/{id}', [SupportTicketController::class, 'close']);
        Route::post('/ticket/upload', [SupportTicketController::class, 'upload']);
        Route::get('/ticket/download/{id}', [SupportTicketController::class, 'download']);

        Route::post('/kyc/didit/session', [KycController::class, 'diditSessionStart']);
        Route::get('/kyc/didit/session', [KycController::class, 'diditSessionStatus']);
        Route::get('/kyc/monitoring', [KycController::class, 'monitoring']);
        Route::get('/kyc/provider-health', [KycController::class, 'providerHealth']);
        Route::get('/kyc', [KycController::class, 'index']);
        Route::post('/kyc', [KycController::class, 'submit']);
        Route::get('/kyc/{kycSubmission}', [KycController::class, 'show']);
        Route::post('/kyc/{kycSubmission}/resubmit', [KycController::class, 'resubmit']);

        Route::get('/virtual-card/list', [VirtualCardController::class, 'index']);
        Route::get('/virtual-card/view/{id}', [VirtualCardController::class, 'show']);
        Route::post('/virtual-card/store', [VirtualCardController::class, 'store']);
        Route::post('/virtual-card/add/fund/{id}', [VirtualCardController::class, 'addFund']);
        Route::post('/virtual-card/withdraw/{id}', [VirtualCardController::class, 'withdraw']);
        Route::post('/virtual-card/upgrade-limit/{id}', [VirtualCardController::class, 'upgradeLimit']);
        Route::post('/virtual-card/controls/{id}', [VirtualCardController::class, 'controls']);
        Route::post('/virtual-card/cancel/{id}', [VirtualCardController::class, 'cancel']);
        Route::post('/virtual-card/confidential/{id}', [VirtualCardController::class, 'confidential']);
        Route::post('/virtual-card/refresh/{id}', [VirtualCardController::class, 'refresh']);
        Route::get('/virtual-card/transaction', [VirtualCardController::class, 'transaction']);
        Route::get('/virtual-card/transaction/export', [VirtualCardController::class, 'transactionExport']);
        Route::get('/virtual-card/transaction/{id}', [VirtualCardController::class, 'transactionDetails']);
    });
});
