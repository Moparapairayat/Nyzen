<?php

return [
    'statuses' => [
        'not_started',
        'session_created',
        'in_review',
        'approved',
        'rejected',
        'expired',
        'escalated',
    ],

    'initial_status' => 'not_started',

    'terminal_statuses' => [
        'approved',
        'rejected',
        'expired',
    ],

    'transitions' => [
        'not_started' => ['session_created', 'in_review', 'approved', 'rejected', 'expired'],
        'session_created' => ['in_review', 'approved', 'rejected', 'expired', 'escalated'],
        'in_review' => ['approved', 'rejected', 'expired', 'escalated'],
        'escalated' => ['in_review', 'approved', 'rejected', 'expired'],
        'approved' => [],
        'rejected' => ['session_created', 'in_review'],
        'expired' => ['session_created', 'in_review'],
    ],

    'tiers' => [
        'basic',
        'advanced',
    ],

    'risk' => [
        'shared_ip_threshold' => (int) env('KYC_SHARED_IP_THRESHOLD', 3),
        'score_escalation_threshold' => (int) env('KYC_RISK_ESCALATION_THRESHOLD', 70),
        'score_high_threshold' => (int) env('KYC_RISK_HIGH_THRESHOLD', 50),
        'review_stuck_minutes' => (int) env('KYC_REVIEW_STUCK_MINUTES', 20),
    ],

    'retention' => [
        'pii_days' => (int) env('KYC_PII_RETENTION_DAYS', 90),
        'access_log_days' => (int) env('KYC_ACCESS_LOG_RETENTION_DAYS', 120),
        'webhook_log_days' => (int) env('KYC_WEBHOOK_LOG_RETENTION_DAYS', 120),
    ],

    'reason_map' => [
        'document_blurry' => [
            'en' => 'Document image is blurry. Please retake in good lighting.',
            'bn' => 'ডকুমেন্টের ছবি ঝাপসা হয়েছে। ভালো আলোতে আবার তুলুন।',
            'tips' => [
                'Retake photo in bright light',
                'Keep all edges visible',
                'Avoid camera shake',
            ],
        ],
        'document_expired' => [
            'en' => 'Document appears expired. Upload a valid document.',
            'bn' => 'ডকুমেন্টের মেয়াদ শেষ। বৈধ ডকুমেন্ট আপলোড করুন।',
            'tips' => [
                'Check expiry date',
                'Upload a currently valid document',
            ],
        ],
        'face_mismatch' => [
            'en' => 'Face did not match the document.',
            'bn' => 'ডকুমেন্টের ছবির সাথে মুখের মিল পাওয়া যায়নি।',
            'tips' => [
                'Remove cap/mask/glasses',
                'Stay centered during selfie step',
            ],
        ],
        'unsupported_country' => [
            'en' => 'KYC is currently unavailable for selected country.',
            'bn' => 'নির্বাচিত দেশের জন্য KYC বর্তমানে উপলব্ধ নয়।',
            'tips' => [
                'Confirm profile country',
                'Contact support if your country should be supported',
            ],
        ],
        'generic_rejected' => [
            'en' => 'Verification did not pass. Please review and resubmit.',
            'bn' => 'ভেরিফিকেশন সম্পন্ন হয়নি। দেখে আবার সাবমিট করুন।',
            'tips' => [
                'Use clear document photos',
                'Ensure details match your profile',
            ],
        ],
    ],
];
