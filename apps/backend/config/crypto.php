<?php

return [
    'provider' => env('CRYPTO_PROVIDER', 'circle'),
    'mode' => env('CRYPTO_ENVIRONMENT', env('CRYPTO_MODE', 'sandbox')),
    'custody_model' => env('CRYPTO_CUSTODY_MODEL', 'developer_controlled'),
    'buy_fee_percent' => (float) env('CRYPTO_BUY_FEE_PERCENT', 1.50),
    'sell_fee_percent' => (float) env('CRYPTO_SELL_FEE_PERCENT', 1.00),
    'assets' => [
        'ETH' => [
            'name' => 'Ethereum',
            'icon' => 'diamond-outline',
            'price_usd' => 3140.00,
            'change_24h_pct' => 2.1,
            'market_cap_label' => '$380B',
            'networks' => [
                [
                    'code' => 'ERC20',
                    'label' => 'Ethereum',
                    'send_fee_usd' => 3.00,
                    'address_prefix' => '0x',
                    'circle' => [
                        'blockchain_live' => 'ETH',
                        'blockchain_sandbox' => 'ETH-SEPOLIA',
                        'token_address_live' => null,
                        'token_address_sandbox' => null,
                        'is_native' => true,
                    ],
                ],
            ],
            'minimum_buy_fiat' => 10,
            'minimum_sell_asset' => 0.001,
            'minimum_send_asset' => 0.001,
        ],
        'USDC' => [
            'name' => 'USD Coin',
            'icon' => 'wallet-outline',
            'price_usd' => 1.00,
            'change_24h_pct' => 0.0,
            'market_cap_label' => '$54B',
            'networks' => [
                [
                    'code' => 'POLYGON',
                    'label' => 'Polygon',
                    'send_fee_usd' => 0.20,
                    'address_prefix' => '0x',
                    'circle' => [
                        'blockchain_live' => 'MATIC',
                        'blockchain_sandbox' => 'MATIC-AMOY',
                        'token_address_live' => env('CIRCLE_USDC_MATIC_TOKEN_ADDRESS', '0x3c499c542cEF5E3811e1192ce70d8cc03d5c3359'),
                        'token_address_sandbox' => env('CIRCLE_USDC_MATIC_AMOY_TOKEN_ADDRESS', '0x41E94Eb019C0762f9Bf4aFbcF321f1bFAe29F498'),
                        'is_native' => false,
                    ],
                ],
                [
                    'code' => 'BASE',
                    'label' => 'Base',
                    'send_fee_usd' => 0.15,
                    'address_prefix' => '0x',
                    'circle' => [
                        'blockchain_live' => 'BASE',
                        'blockchain_sandbox' => 'BASE-SEPOLIA',
                        'token_address_live' => env('CIRCLE_USDC_BASE_TOKEN_ADDRESS', '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'),
                        'token_address_sandbox' => env('CIRCLE_USDC_BASE_SEPOLIA_TOKEN_ADDRESS', '0x036CbD53842c5426634e7929541eC2318f3dCF7e'),
                        'is_native' => false,
                    ],
                ],
                [
                    'code' => 'ERC20',
                    'label' => 'Ethereum',
                    'send_fee_usd' => 5.00,
                    'address_prefix' => '0x',
                    'circle' => [
                        'blockchain_live' => 'ETH',
                        'blockchain_sandbox' => 'ETH-SEPOLIA',
                        'token_address_live' => env('CIRCLE_USDC_ETH_TOKEN_ADDRESS', '0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'),
                        'token_address_sandbox' => env('CIRCLE_USDC_ETH_SEPOLIA_TOKEN_ADDRESS', '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'),
                        'is_native' => false,
                    ],
                ],
            ],
            'minimum_buy_fiat' => 5,
            'minimum_sell_asset' => 1,
            'minimum_send_asset' => 1,
        ],
    ],
];
