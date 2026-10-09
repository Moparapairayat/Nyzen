<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
        'from' => env('RESEND_FROM'),
        'url' => env('RESEND_URL', 'https://api.resend.com/emails'),
    ],

    'onesignal' => [
        'app_id' => env('ONESIGNAL_APP_ID'),
        'api_key' => env('ONESIGNAL_API_KEY'),
        'base_url' => env('ONESIGNAL_BASE_URL', 'https://api.onesignal.com'),
        'timeout_seconds' => (int) env('ONESIGNAL_TIMEOUT_SECONDS', 15),
    ],

    'currencyapi' => [
        'api_key' => env('CURRENCYAPI_API_KEY'),
        'base_url' => env('CURRENCYAPI_BASE_URL', 'https://api.currencyapi.com/v3'),
        'timeout_seconds' => (int) env('CURRENCYAPI_TIMEOUT_SECONDS', 15),
        'cache_minutes' => (int) env('CURRENCYAPI_CACHE_MINUTES', 30),
        'base_currency' => env('CURRENCYAPI_BASE_CURRENCY', 'USD'),
    ],

    'currencylayer' => [
        'api_key' => env('CURRENCYLAYER_API_KEY', env('CURRENCYLAYER_ACCESS_KEY')),
        'base_url' => env('CURRENCYLAYER_BASE_URL', 'https://api.currencylayer.com'),
        'timeout_seconds' => (int) env('CURRENCYLAYER_TIMEOUT_SECONDS', 15),
    ],

    'bkash' => [
        'base_url' => env('BKASH_BASE_URL'),
        'username' => env('BKASH_USERNAME'),
        'password' => env('BKASH_PASSWORD'),
        'app_key' => env('BKASH_APP_KEY'),
        'app_secret' => env('BKASH_APP_SECRET'),
        'timeout_seconds' => (int) env('BKASH_TIMEOUT_SECONDS', 25),
    ],

    'reloadly' => [
        'client_id' => env('RELOADLY_CLIENT_ID'),
        'client_secret' => env('RELOADLY_CLIENT_SECRET'),
        'environment' => env('RELOADLY_ENVIRONMENT', 'sandbox'),
        'auth_url' => env('RELOADLY_AUTH_URL', 'https://auth.reloadly.com/oauth/token'),
        'base_url' => env(
            'RELOADLY_BASE_URL',
            env('RELOADLY_ENVIRONMENT', 'sandbox') === 'live'
                ? 'https://topups.reloadly.com'
                : 'https://topups-sandbox.reloadly.com',
        ),
        'audience' => env(
            'RELOADLY_AUDIENCE',
            env('RELOADLY_ENVIRONMENT', 'sandbox') === 'live'
                ? 'https://topups.reloadly.com'
                : 'https://topups-sandbox.reloadly.com',
        ),
        'timeout_seconds' => (int) env('RELOADLY_TIMEOUT_SECONDS', 20),
        'sender_country_code' => env('RELOADLY_SENDER_COUNTRY_CODE'),
        'sender_phone' => env('RELOADLY_SENDER_PHONE'),
    ],

    'didit' => [
        'environment' => env('DIDIT_ENVIRONMENT', 'sandbox'),
        'api_key' => env('DIDIT_API_KEY'),
        // Which Didit workflow runs ("KYC + AML": ID, liveness, face match, AML, IP): per-session config, not a secret.
        'workflow_id' => env('DIDIT_WORKFLOW_ID', '98d5ddb3-3269-4852-9e46-2ec0a5c6be4b'),
        'base_url' => env('DIDIT_BASE_URL', 'https://verification.didit.me'),
        'callback_url' => env('DIDIT_CALLBACK_URL'),
        'callback_method' => env('DIDIT_CALLBACK_METHOD', 'initiator'),
        'language' => env('DIDIT_LANGUAGE', 'en'),
        'send_notification_emails' => filter_var(
            env('DIDIT_SEND_NOTIFICATION_EMAILS', false),
            FILTER_VALIDATE_BOOLEAN,
        ),
        'webhook_secret' => env('DIDIT_WEBHOOK_SECRET'),
        'timeout_seconds' => (int) env('DIDIT_TIMEOUT_SECONDS', 25),
        'create_session_path' => env('DIDIT_CREATE_SESSION_PATH', '/v3/session/'),
        // v3 serves a session's status and its decision from the same place.
        'session_path_template' => env('DIDIT_SESSION_PATH_TEMPLATE', '/v3/session/{sessionId}/decision/'),
        'session_decision_path_template' => env(
            'DIDIT_SESSION_DECISION_PATH_TEMPLATE',
            '/v3/session/{sessionId}/decision/',
        ),
    ],

    // Signing in with Google or Apple: the app ids a sign-in token may be issued for.
    // Google: the web client id the app asks tokens for (and any others, comma-separated).
    // Apple: the app's bundle id, com.nyzen.user.
    'social' => [
        'google_client_ids' => env('GOOGLE_CLIENT_IDS', ''),
        'apple_client_ids' => env('APPLE_CLIENT_IDS', 'com.nyzen.user'),
    ],

    'site' => [
        'url' => env('SITE_URL', 'https://nyzen.one'),
        // Where messages from the website's contact form are sent.
        'contact_inbox' => env('CONTACT_INBOX', 'hello@nyzen.one'),
    ],

    // Sign-up mobile codes go out on WhatsApp through NyZen's own gateway (apps/wa-gateway).
    'whatsapp' => [
        'gateway_url' => env('WA_GATEWAY_URL', 'http://127.0.0.1:3001'),
        'gateway_token' => env('WA_GATEWAY_TOKEN'),
        // A new account's mobile number must be confirmed with a WhatsApp code.
        'require_mobile_otp' => (bool) env('MOBILE_OTP_REQUIRED', true),
        // All numbers together, per day: a ceiling against abuse.
        'daily_cap' => (int) env('WHATSAPP_OTP_DAILY_CAP', 500),
    ],

    // Mobile wallet (bKash, Nagad…) transfers are sent by the operations team by hand. Anything
    // waiting longer than this is reported to the operations inbox, once.
    'mfs' => [
        'payout_alert_minutes' => (int) env('MFS_PAYOUT_ALERT_MINUTES', 30),
        'ops_inbox' => env('MFS_OPS_INBOX', env('CONTACT_INBOX', 'hello@nyzen.one')),
    ],

    // Guessing a visitor's country from their internet address, to preselect it at sign-up.
    // Behind Cloudflare its country header is used; otherwise MaxMind's free GeoLite2 file,
    // fetched with `php artisan geoip:update` once a (free) licence key is set.
    'geoip' => [
        'database' => env('GEOIP_DATABASE', storage_path('app/geoip/GeoLite2-Country.mmdb')),
        'license_key' => env('MAXMIND_LICENSE_KEY'),
    ],

    'payment_links' => [
        'base_url' => env('PAYMENT_LINK_BASE_URL', 'https://nyzen.one/pay'),
    ],

    // Who issues cards: ziiropay (NFC Dollar Cards, Google Pay and Apple Pay) or the older
    // strowallet cards. ZiiroPay is where StroWallet moved its card business.
    'cards' => [
        // Reloadable cards a customer may hold at once: the card partner's own limit per email.
        'max_per_customer' => (int) env('CARD_MAX_PER_CUSTOMER', 3),
        // Below this, our ZiiroPay balance can't fund many more cards or top-ups: operations is told.
        'float_alert_below' => (float) env('CARD_FLOAT_ALERT_BELOW', 100),
        // One-time (non-reloadable) cards: loaded once, no card KYC. Off while ZiiroPay has them paused.
        'one_time' => [
            'enabled' => (bool) env('ONE_TIME_CARDS_ENABLED', false),
            'networks' => env('ONE_TIME_CARD_NETWORKS', 'visa,mastercard'),
            // What the customer pays to make one: ZiiroPay charges 2.00 USD + 2%, we add a dollar.
            'fee_fixed' => (float) env('ONE_TIME_CARD_FEE_FIXED', 3.00),
            'fee_percent' => (float) env('ONE_TIME_CARD_FEE_PERCENT', 2.0),
            'min_amount' => (float) env('ONE_TIME_CARD_MIN', 5),
            'max_amount' => (float) env('ONE_TIME_CARD_MAX', 1000),
            'max_per_customer' => (int) env('ONE_TIME_CARD_MAX_PER_CUSTOMER', 10),
            // Sandbox only: make a pretend card instead of asking ZiiroPay, to try the flow while they're paused.
            'simulate_in_sandbox' => (bool) env('ONE_TIME_CARDS_SANDBOX_SIMULATE', false),
        ],
        'provider' => env('CARD_PROVIDER', 'ziiropay'),
    ],

    // Strowallet's successor for USDT addresses and cards.
    'ziiropay' => [
        'public_key' => env('ZIIROPAY_PUBLIC_KEY'),
        'mode' => env('ZIIROPAY_MODE', 'sandbox'),
        'base_url' => env('ZIIROPAY_BASE_URL', 'https://ziiropay.com/api'),
        'webhook_token' => env('ZIIROPAY_WEBHOOK_TOKEN', env('STROWALLET_WEBHOOK_TOKEN')),
    ],


    // The TRON blockchain, read directly: a USDT deposit is credited only once the chain itself
    // shows a confirmed transfer of real USDT (Tether's own contract) to the customer's address.
    // The admin panel's own domain (e.g. admin.nyzen.one); empty serves it at /admin.
    'admin' => [
        'domain' => env('ADMIN_DOMAIN'),
    ],

    'tron' => [
        'api_url' => env('TRONGRID_API_URL', 'https://api.trongrid.io'),
        'api_key' => env('TRONGRID_API_KEY'),
        'usdt_contract' => env('TRON_USDT_CONTRACT', 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t'),
    ],

    'strowallet' => [
        'public_key' => env('STROWALLET_PUBLIC_KEY'),
        'secret_key' => env('STROWALLET_SECRET_KEY'),
        'mode' => env('STROWALLET_MODE', 'sandbox'),
        'card_type' => env('STROWALLET_CARD_TYPE', 'visa'),
        // Networks customers may choose between when they order a card. Visa only for now: the
        // provider has lost access to its Mastercard issuer (add mastercard back once restored).
        'card_networks' => env('STROWALLET_CARD_NETWORKS', 'visa'),
        // What NyZen charges, in USD, to issue a virtual card. Set here, never by the app.
        'card_issue_fee' => env('STROWALLET_CARD_ISSUE_FEE', 6),
        // The least a reloadable card is first loaded with when it's made (it stays on the card).
        'card_first_top_up' => (float) env('CARD_FIRST_TOP_UP', 4),
        'base_url' => env('STROWALLET_BASE_URL', 'https://strowallet.com/api/bitvcard'),
        // Every card needs its owner registered at Strowallet first, as a card holder.
        'cardholder_endpoint' => env('STROWALLET_CARDHOLDER_ENDPOINT', 'https://strowallet.com/api/bitvcard/create-user/'),
        // Strowallet's card webhook (set once in their dashboard) goes to /api/v1/webhooks/strowallet/<this token>.
        'webhook_token' => env('STROWALLET_WEBHOOK_TOKEN'),
        // What a card top-up costs the customer: the card partner's funding fee plus a little
        // (ZiiroPay charges 1.50 USD + 2%; this keeps a small margin on every amount).
        'card_fund_fee_fixed' => (float) env('STROWALLET_CARD_FUND_FEE_FIXED', 1.90),
        'card_fund_fee_percent' => (float) env('STROWALLET_CARD_FUND_FEE_PERCENT', 2.0),
        // USDT (TRON, TRC20) deposits: each customer gets a permanent address; what arrives
        // is checked against Strowallet's history before it is added to their USD wallet.
        'usdt' => [
            // Made by ZiiroPay (Strowallet moved USDT addresses there). No trailing slash: ZiiroPay
            // redirects one, and the redirect turns the POST into a GET.
            'address_endpoint' => env('USDT_ADDRESS_ENDPOINT', 'https://ziiropay.com/api/generate-address'),
            // sandbox | live for USDT addresses only; empty follows ZIIROPAY_MODE.
            'mode' => env('USDT_MODE', 'sandbox'),
            // Only for addresses StroWallet made before the move, and only with the StroWallet key:
            // the one place their off-chain deposits can be confirmed.
            'history_endpoint' => env('USDT_HISTORY_ENDPOINT', 'https://strowallet.com/api/get-usdt-history/'),
            // Below this nothing is credited (network fees would eat it); it waits for review.
            'min_deposit' => (float) env('USDT_MIN_DEPOSIT', 5),
            // Above this a deposit waits for a person to look at it before it is credited.
            'review_above' => (float) env('USDT_REVIEW_ABOVE', 2000),
            // What a deposit costs the customer: Strowallet's own USDT deposit fee, passed on
            // (0.20 USDT + 1.5% on every plan).
            'fee_percent' => (float) env('USDT_DEPOSIT_FEE_PERCENT', 1.5),
            'fee_fixed' => (float) env('USDT_DEPOSIT_FEE_FIXED', 0.2),
            // Where the daily check writes when the numbers don't add up.
            'ops_inbox' => env('USDT_OPS_INBOX', env('CONTACT_INBOX', 'hello@nyzen.one')),
        ],
        'timeout_seconds' => (int) env('STROWALLET_TIMEOUT_SECONDS', 25),
        'create_card_endpoint' => env(
            'STROWALLET_CREATE_CARD_ENDPOINT',
            'https://strowallet.com/api/bitvcard/create-card',
        ),
        'card_details_endpoint' => env(
            'STROWALLET_CARD_DETAILS_ENDPOINT',
            'https://strowallet.com/api/bitvcard/fetch-card-detail',
        ),
        'card_transactions_endpoint' => env(
            'STROWALLET_CARD_TRANSACTIONS_ENDPOINT',
            'https://strowallet.com/api/bitvcard/card-transactions',
        ),
        'fund_card_endpoint' => env(
            'STROWALLET_FUND_CARD_ENDPOINT',
            'https://strowallet.com/api/bitvcard/fund-card',
        ),
        'withdraw_card_endpoint' => env(
            'STROWALLET_WITHDRAW_CARD_ENDPOINT',
            'https://strowallet.com/api/bitvcard/card_withdraw',
        ),
        'upgrade_card_limit_endpoint' => env(
            'STROWALLET_UPGRADE_CARD_LIMIT_ENDPOINT',
            'https://strowallet.com/api/bitvcard/upgradecardlimit',
        ),
        'freeze_unfreeze_endpoint' => env(
            'STROWALLET_FREEZE_UNFREEZE_ENDPOINT',
            'https://strowallet.com/api/bitvcard/action/status',
        ),
        'terminate_card_endpoint' => env(
            'STROWALLET_TERMINATE_CARD_ENDPOINT',
            'https://strowallet.com/api/bitvcard/cards/terminate',
        ),
        'terminate_action' => env('STROWALLET_TERMINATE_ACTION', 'terminate'),
    ],

    'card_providers' => [
        'virtual' => env('VIRTUAL_CARD_PROVIDER', 'strowallet'),
        'physical' => env('PHYSICAL_CARD_PROVIDER', 'coming_soon'),
    ],

    'add_money' => [
        // Shared secret for the generic add-money webhook.
        // SECURITY: the handler currently allows the request through when this
        // is unset (audit finding C1). Set it, then flip the guard in
        // WalletFundingController::assertAddMoneyWebhookSecret() to fail closed.
        'webhook_secret' => env('ADD_MONEY_WEBHOOK_SECRET'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

];
