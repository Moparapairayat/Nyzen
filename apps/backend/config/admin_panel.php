<?php

return [
    /*
    |--------------------------------------------------------------------------
    | Allowed Admin Roles
    |--------------------------------------------------------------------------
    |
    | Any role listed here can sign in to /admin. Route access still depends
    | on the route matrix below.
    |
    */
    'allowed_roles' => [
        'super_admin',
        'admin',
        'compliance_admin',
        'finance_admin',
        'operations_admin',
    ],

    /*
    |--------------------------------------------------------------------------
    | Role-Based Route Access
    |--------------------------------------------------------------------------
    |
    | For security hardening, non super-admin roles are restricted to only
    | the routes listed here. Route patterns support wildcard matching.
    |
    */
    'role_route_access' => [
        'super_admin' => ['admin.*'],

        // Core admin (current active non-super role)
        'admin' => [
            'admin.*',
        ],

        // Compliance-focused role
        'compliance_admin' => [
            'admin.dashboard',
            'admin.logout',
            'admin.users.*',
            'admin.kyc.*',
        ],

        // Finance-focused role
        'finance_admin' => [
            'admin.dashboard',
            'admin.logout',
            'admin.transactions.*',
            'admin.deposit.*',
            'admin.send.money.*',
            'admin.request.money.*',
            'admin.airtime.*',
            'admin.utility.bill.*',
            'admin.gift.card.*',
            'admin.investment.*',
            'admin.donation.*',
            'admin.education.*',
            'admin.microfinance.*',
            'admin.setting.microfinance.*',
            'admin.payment.*',
            'admin.promotion.offer.*',
        ],

        // Operations-focused role
        'operations_admin' => [
            'admin.dashboard',
            'admin.logout',
            'admin.users.*',
            'admin.transactions.*',
        ],
    ],
];
