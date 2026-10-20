<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Trusted proxies
    |--------------------------------------------------------------------------
    |
    | Who may tell the app the visitor's real address. Leave empty when nothing
    | sits in front of the server. "cloudflare" trusts Cloudflare's own ranges
    | (below); other entries are IPs or CIDR ranges, comma separated, and the
    | two can be mixed: "cloudflare,10.0.0.1". "*" trusts anyone and is only
    | for a proxy that already strips forged headers.
    |
    */

    'trusted' => env('TRUSTED_PROXIES', ''),

    /*
    | Cloudflare's published ranges, from https://www.cloudflare.com/ips-v4 and
    | https://www.cloudflare.com/ips-v6 (checked 2026-10-20). They change rarely;
    | compare against those pages now and then.
    */

    'cloudflare' => [
        '173.245.48.0/20',
        '103.21.244.0/22',
        '103.22.200.0/22',
        '103.31.4.0/22',
        '141.101.64.0/18',
        '108.162.192.0/18',
        '190.93.240.0/20',
        '188.114.96.0/20',
        '197.234.240.0/22',
        '198.41.128.0/17',
        '162.158.0.0/15',
        '104.16.0.0/13',
        '104.24.0.0/14',
        '172.64.0.0/13',
        '131.0.72.0/22',
        '2400:cb00::/32',
        '2606:4700::/32',
        '2803:f800::/32',
        '2405:b500::/32',
        '2405:8100::/32',
        '2a06:98c0::/29',
        '2c0f:f248::/32',
    ],

];
