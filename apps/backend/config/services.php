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

    'circle' => [
        'api_key' => env('CIRCLE_API_KEY'),
        'base_url' => env('CIRCLE_BASE_URL', 'https://api.circle.com/v1/w3s'),
        'timeout_seconds' => (int) env('CIRCLE_TIMEOUT_SECONDS', 25),
        'environment' => env('CIRCLE_ENVIRONMENT', 'sandbox'),
        'entity_secret_hex' => env('CIRCLE_ENTITY_SECRET_HEX'),
        'wallet_set_id' => env('CIRCLE_WALLET_SET_ID'),
        'account_type' => env('CIRCLE_ACCOUNT_TYPE', 'EOA'),
    ],

    'dodo_payments' => [
        'api_key' => env('DODO_PAYMENTS_API_KEY'),
        'publishable_key' => env('DODO_PAYMENTS_PUBLISHABLE_KEY'),
        'webhook_secret' => env('DODO_PAYMENTS_WEBHOOK_SECRET'),
        'use_native_sdk' => filter_var(env('DODO_PAYMENTS_USE_NATIVE_SDK', false), FILTER_VALIDATE_BOOLEAN),
        'environment' => env('DODO_PAYMENTS_ENVIRONMENT', 'live_mode'),
        'base_url' => env('DODO_PAYMENTS_BASE_URL', 'https://live.dodopayments.com'),
        'timeout_seconds' => (int) env('DODO_PAYMENTS_TIMEOUT_SECONDS', 25),
        'add_money_product_id' => env('DODO_PAYMENTS_ADD_MONEY_PRODUCT_ID'),
        'payment_methods' => env('DODO_PAYMENTS_PAYMENT_METHODS', 'credit,debit'),
    ],

    'currencyapi' => [
        'api_key' => env('CURRENCYAPI_API_KEY'),
        'base_url' => env('CURRENCYAPI_BASE_URL', 'https://api.currencyapi.com/v3'),
        'timeout_seconds' => (int) env('CURRENCYAPI_TIMEOUT_SECONDS', 15),
        'cache_minutes' => (int) env('CURRENCYAPI_CACHE_MINUTES', 1440),
        'base_currency' => env('CURRENCYAPI_BASE_CURRENCY', 'USD'),
    ],

    'binance' => [
        'api_key' => env('BINANCE_API_KEY'),
        'api_secret' => env('BINANCE_API_SECRET'),
        'base_url' => env('BINANCE_BASE_URL', 'https://api.binance.com'),
        'timeout_seconds' => (int) env('BINANCE_TIMEOUT_SECONDS', 20),
        'recv_window' => (int) env('BINANCE_RECV_WINDOW', 5000),
        'deposit_asset' => env('BINANCE_DEPOSIT_ASSET', 'USDT'),
        'deposit_network' => env('BINANCE_DEPOSIT_NETWORK', 'TRX'),
        'deposit_window_minutes' => (int) env('BINANCE_DEPOSIT_WINDOW_MINUTES', 30),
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

    'reloadly_giftcards' => [
        'client_id' => env('RELOADLY_GIFTCARDS_CLIENT_ID', env('RELOADLY_CLIENT_ID')),
        'client_secret' => env('RELOADLY_GIFTCARDS_CLIENT_SECRET', env('RELOADLY_CLIENT_SECRET')),
        'environment' => env('RELOADLY_GIFTCARDS_ENVIRONMENT', env('RELOADLY_ENVIRONMENT', 'sandbox')),
        'auth_url' => env('RELOADLY_GIFTCARDS_AUTH_URL', env('RELOADLY_AUTH_URL', 'https://auth.reloadly.com/oauth/token')),
        'base_url' => env(
            'RELOADLY_GIFTCARDS_BASE_URL',
            env('RELOADLY_GIFTCARDS_ENVIRONMENT', env('RELOADLY_ENVIRONMENT', 'sandbox')) === 'live'
                ? 'https://giftcards.reloadly.com'
                : 'https://giftcards-sandbox.reloadly.com',
        ),
        'audience' => env(
            'RELOADLY_GIFTCARDS_AUDIENCE',
            env('RELOADLY_GIFTCARDS_ENVIRONMENT', env('RELOADLY_ENVIRONMENT', 'sandbox')) === 'live'
                ? 'https://giftcards.reloadly.com'
                : 'https://giftcards-sandbox.reloadly.com',
        ),
        'timeout_seconds' => (int) env('RELOADLY_GIFTCARDS_TIMEOUT_SECONDS', env('RELOADLY_TIMEOUT_SECONDS', 20)),
    ],

    'didit' => [
        'environment' => env('DIDIT_ENVIRONMENT', 'live'),
        'api_key' => env('DIDIT_API_KEY'),
        'workflow_id' => env('DIDIT_WORKFLOW_ID'),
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
        'create_session_path' => env('DIDIT_CREATE_SESSION_PATH', '/v2/session/'),
        'session_path_template' => env('DIDIT_SESSION_PATH_TEMPLATE', '/v2/session/{sessionId}/'),
        'session_decision_path_template' => env(
            'DIDIT_SESSION_DECISION_PATH_TEMPLATE',
            '/v2/session/{sessionId}/decision/',
        ),
    ],

    'strowallet' => [
        'public_key' => env('STROWALLET_PUBLIC_KEY'),
        'secret_key' => env('STROWALLET_SECRET_KEY'),
        'mode' => env('STROWALLET_MODE'),
        'card_type' => env('STROWALLET_CARD_TYPE', 'visa'),
        'base_url' => env('STROWALLET_BASE_URL', 'https://strowallet.com/api/bitvcard'),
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
            'https://strowallet.com/api/bitvcard/action/status',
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
