<?php

return [
    /*
    | The Terms of Service and Privacy Policy versions new accounts agree to.
    | Bump a version whenever its text changes; every account keeps the
    | versions it accepted and when.
    */
    'terms_version' => env('LEGAL_TERMS_VERSION', '2026-09-19'),
    'privacy_version' => env('LEGAL_PRIVACY_VERSION', '2026-09-19'),

    // Youngest age that may open an account.
    'minimum_age' => (int) env('SIGNUP_MINIMUM_AGE', 18),
];
