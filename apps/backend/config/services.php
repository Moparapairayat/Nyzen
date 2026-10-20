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
        // Adding money with bKash: off, as taka paid in can't pay for cards (ZiiroPay settles
        // those from our account with it). Mobile wallet payouts don't depend on this.
        'add_money_enabled' => (bool) env('BKASH_ADD_MONEY_ENABLED', false),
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

    // Cards come from ZiiroPay: NFC Dollar Cards that work in Google Pay and Apple Pay.
    'cards' => [
        // Reloadable cards a customer may hold at once: the card partner's own limit per email.
        'max_per_customer' => (int) env('CARD_MAX_PER_CUSTOMER', 3),
        // Below this, our ZiiroPay balance can't fund many more cards or top-ups: operations is told.
        'float_alert_below' => (float) env('CARD_FLOAT_ALERT_BELOW', 100),
        // What NyZen charges, in USD, to issue a reloadable card. Set here, never by the app.
        'issue_fee' => (float) env('CARD_ISSUE_FEE', 6),
        // The least a reloadable card is first loaded with when it's made (it stays on the card).
        'first_top_up' => (float) env('CARD_FIRST_TOP_UP', 4),
        // What a card top-up costs the customer: ZiiroPay's funding fee plus a little
        // (ZiiroPay charges 1.50 USD + 2%; this keeps a small margin on every amount).
        'fund_fee_fixed' => (float) env('CARD_FUND_FEE_FIXED', 1.90),
        'fund_fee_percent' => (float) env('CARD_FUND_FEE_PERCENT', 2.0),
    ],

    // ZiiroPay: cards and USDT addresses. Docs: https://ziiropay.readme.io
    'ziiropay' => [
        'public_key' => env('ZIIROPAY_PUBLIC_KEY'),
        'mode' => env('ZIIROPAY_MODE', 'sandbox'),
        'base_url' => env('ZIIROPAY_BASE_URL', 'https://ziiropay.com/api'),
        // The webhook set once in ZiiroPay's dashboard goes to /api/v1/webhooks/ziiropay/<this token>.
        'webhook_token' => env('ZIIROPAY_WEBHOOK_TOKEN'),
        // The only addresses ZiiroPay sends webhooks from (comma separated); empty takes any.
        'webhook_ips' => env('ZIIROPAY_WEBHOOK_IPS', '67.223.118.202'),
        'timeout_seconds' => (int) env('ZIIROPAY_TIMEOUT_SECONDS', 25),
    ],

    // The bank behind every customer's USD account details. Until a partner bank is signed these
    // are demo values: a made-up bank whose routing numbers fail the ABA check, so no real bank
    // can ever take a payment meant for it. Each customer's account number is their own.
    'usd_account' => [
        'bank_name' => env('USD_ACCOUNT_BANK_NAME', 'Harbor Point Bank, N.A.'),
        'bank_address' => env('USD_ACCOUNT_BANK_ADDRESS', '400 Harbor Boulevard, Suite 1200, New York, NY 10004, United States'),
        'ach_routing' => env('USD_ACCOUNT_ACH_ROUTING', '021000099'),
        'wire_routing' => env('USD_ACCOUNT_WIRE_ROUTING', '021000098'),
        'swift' => env('USD_ACCOUNT_SWIFT', 'HRBPUS33XXX'),
        'account_type' => env('USD_ACCOUNT_TYPE', 'Checking'),
    ],

    // Stablecoin (USDT, USDC) deposits and USDT sends: each customer gets permanent addresses in
    // a ZiiroPay sub-account of their own; what arrives is checked against ZiiroPay's history of it.
    'usdt' => [
        // sandbox | live for USDT addresses only; empty follows ZIIROPAY_MODE.
        'mode' => env('USDT_MODE'),
        // Networks offered, in the order shown: TRC20, BEP20, SOL, POLYGON, ETHEREUM, ARBITRUM,
        // BASE, OPTIMISM, AVALANCHE, PLASMA (UsdtNetworks lists the coins that run on each).
        'networks' => env('USDT_NETWORKS', 'TRC20,BEP20,SOL,POLYGON,ETHEREUM,ARBITRUM,BASE,OPTIMISM,AVALANCHE,PLASMA'),
        // Coins that can be received: USDT goes to the USDT or USD balance, USDC to USD.
        'coins' => env('USDT_COINS', 'USDT,USDC'),
        // Below this nothing is credited (network fees would eat it); it waits for review.
        'min_deposit' => (float) env('USDT_MIN_DEPOSIT', 5),
        // Above this a deposit waits for a person to look at it before it is credited.
        'review_above' => (float) env('USDT_REVIEW_ABOVE', 2000),
        // What a deposit costs the customer. ZiiroPay charges nothing to receive into a
        // sub-account, so this is NyZen's own fee (it also covers the 1.50 USDT it later costs
        // to move the coins on, from the sub-account to the main account).
        'fee_percent' => (float) env('USDT_DEPOSIT_FEE_PERCENT', 1.5),
        'fee_fixed' => (float) env('USDT_DEPOSIT_FEE_FIXED', 0.2),
        // Sending USDT out to an address of the customer's choosing (ZiiroPay SendCoins).
        'send_enabled' => (bool) env('USDT_SEND_ENABLED', true),
        'send_min' => (float) env('USDT_SEND_MIN', 10),
        'send_max' => (float) env('USDT_SEND_MAX', 5000),
        // What one customer may send in a rolling 24 hours.
        'send_daily_max' => (float) env('USDT_SEND_DAILY_MAX', 10000),
        // Above this a send waits for a person before it goes.
        'send_review_above' => (float) env('USDT_SEND_REVIEW_ABOVE', 1000),
        // What a send costs the customer: covers ZiiroPay's fee, 1.50 USDT on every network,
        // a fixed part plus a share.
        'send_fee_fixed' => (float) env('USDT_SEND_FEE_FIXED', 2.0),
        'send_fee_percent' => (float) env('USDT_SEND_FEE_PERCENT', 0.5),
        // Extra on a network that comes to cost more, as NETWORK:extra pairs ("ETHEREUM:2");
        // none while ZiiroPay charges the same everywhere.
        'send_network_fees' => env('USDT_SEND_NETWORK_FEES', ''),
        // What ZiiroPay takes from a sub-account for each SendCoins, on every network.
        'provider_send_fee' => (float) env('USDT_PROVIDER_SEND_FEE', 1.5),
        // Moving NyZen's part of each sub-account (deposits added to USD, and deposit fees) to
        // the main ZiiroPay account, which pays for cards. Off until turned on in the admin panel.
        'sweep_enabled' => (bool) env('USDT_SWEEP_ENABLED', false),
        // The main account's own USDT address, from the ZiiroPay dashboard, and its network.
        'sweep_address' => env('USDT_SWEEP_ADDRESS', ''),
        'sweep_network' => env('USDT_SWEEP_NETWORK', 'TRC20'),
        // Less than this is left for later: each move costs the 1.50 USDT fee.
        'sweep_min' => (float) env('USDT_SWEEP_MIN', 50),
        // Where the daily check writes when the numbers don't add up.
        'ops_inbox' => env('USDT_OPS_INBOX', env('CONTACT_INBOX', 'hello@nyzen.one')),
    ],

    // The admin panel's own domain (e.g. admin.nyzen.one); empty serves it at /admin.
    'admin' => [
        'domain' => env('ADMIN_DOMAIN'),
    ],

    'add_money' => [
        // Shared secret for the generic add-money webhook. Without it the webhook turns
        // everyone away.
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
