<?php

return [
    /*
    | A logo image per biller, keyed by biller id. Either a full URL, or a file
    | we serve ourselves from public/ (for example 'billers/dpdc.png'), which is
    | turned into an absolute URL with the app's own address. Until a biller has
    | one, the app shows its initials.
    */
    'logos' => [
        'dpdc' => 'billers/dpdc.png',
        'desco' => 'billers/desco.png',
        'nesco' => 'billers/nesco.png',
        'breb' => 'billers/breb.png',
        'titas' => 'billers/titas.png',
        'dhaka_wasa' => 'billers/dhaka_wasa.png',
        'land_tax' => 'billers/land_tax.png',
    ],
];
