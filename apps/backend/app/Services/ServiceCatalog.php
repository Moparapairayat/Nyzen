<?php

namespace App\Services;

use App\Models\ServiceCatalogItem;
use Illuminate\Support\Collection;

/**
 * What the service catalog offers: airtime countries and operators, mobile wallets and schools.
 */
final class ServiceCatalog
{
    /**
     * @return Collection<int, ServiceCatalogItem>
     */
    public function catalogItems(string $module, string $category): Collection
    {
        return ServiceCatalogItem::query()
            ->where('module', strtolower($module))
            ->where('category', strtolower($category))
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();
    }

    /**
     * @return list<string>
     */
    public function mfsPurposeCatalog(): array
    {
        return [
            'Personal',
            'Family Support',
            'Business Payment',
            'Merchant Payment',
            'Salary Support',
            'Emergency Transfer',
            'Bill Payment',
        ];
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    public function mfsProviderCatalog(): array
    {
        $defaults = [
            'bkash' => [
                'id' => 'bkash',
                'code' => 'BKASH',
                'name' => 'bKash',
                'location' => 'Bangladesh',
                'color' => '#E11D48',
                'icon' => 'phone-portrait-outline',
                'currency' => 'BDT',
                'country_code' => 'BD',
                'field_hint' => 'Use the active bKash wallet number registered to the recipient.',
                'wallet_types' => ['Personal'],
                'service_types' => [
                    ['label' => 'Send', 'fee_bdt' => 8, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 10 minutes'],
                ],
                'quick_amounts' => [200, 500, 1000, 2000, 5000],
            ],
            'nagad' => [
                'id' => 'nagad',
                'code' => 'NAGAD',
                'name' => 'Nagad',
                'location' => 'Bangladesh',
                'color' => '#F97316',
                'icon' => 'wallet-outline',
                'currency' => 'BDT',
                'country_code' => 'BD',
                'field_hint' => 'Enter the Nagad wallet number exactly as it is registered with the recipient.',
                'wallet_types' => ['Personal'],
                'service_types' => [
                    ['label' => 'Send', 'fee_bdt' => 7, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 8 minutes'],
                ],
                'quick_amounts' => [200, 500, 1000, 2500, 5000],
            ],
            'rocket' => [
                'id' => 'rocket',
                'code' => 'ROCKET',
                'name' => 'Rocket',
                'location' => 'Bangladesh',
                'color' => '#7C3AED',
                'icon' => 'rocket-outline',
                'currency' => 'BDT',
                'country_code' => 'BD',
                'field_hint' => 'Use the Rocket wallet number or merchant wallet ID assigned to the recipient.',
                'wallet_types' => ['Personal'],
                'service_types' => [
                    ['label' => 'Send', 'fee_bdt' => 9, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 12 minutes'],
                ],
                'quick_amounts' => [200, 500, 1000, 3000, 5000],
            ],
            'upay' => [
                'id' => 'upay',
                'code' => 'UPAY',
                'name' => 'Upay',
                'location' => 'Bangladesh',
                'color' => '#0EA5E9',
                'icon' => 'cash-outline',
                'currency' => 'BDT',
                'country_code' => 'BD',
                'field_hint' => 'Enter the Upay wallet number that should receive the transfer.',
                'wallet_types' => ['Personal'],
                'service_types' => [
                    ['label' => 'Send', 'fee_bdt' => 7, 'min_amount' => 50, 'max_amount' => 25000, 'eta' => 'Processing within 10 minutes'],
                ],
                'quick_amounts' => [200, 500, 1000, 2000, 5000],
            ],
        ];

        $catalog = $this->catalogItems('mfs', 'provider')
            ->map(function (ServiceCatalogItem $item): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $serviceTypes = collect((array) ($meta['service_types'] ?? []))
                    ->map(function ($row): array {
                        $item = is_array($row) ? $row : [];

                        return [
                            'label' => trim((string) ($item['label'] ?? 'Send')),
                            'fee_bdt' => round((float) ($item['fee_bdt'] ?? 0), 2),
                            'min_amount' => round((float) ($item['min_amount'] ?? 1), 2),
                            'max_amount' => round((float) ($item['max_amount'] ?? 25000), 2),
                            'eta' => trim((string) ($item['eta'] ?? 'Processing within 10 minutes')),
                        ];
                    })
                    ->filter(fn (array $row): bool => strtolower($row['label']) === 'send')
                    ->filter(fn (array $row): bool => $row['label'] !== '')
                    ->values()
                    ->all();

                if ($serviceTypes === []) {
                    $serviceTypes = [
                        ['label' => 'Send', 'fee_bdt' => 0.0, 'min_amount' => 50.0, 'max_amount' => 25000.0, 'eta' => 'Processing within 10 minutes'],
                    ];
                }

                return [
                    'id' => strtolower((string) ($item->code ?: ('mfs-'.$item->id))),
                    'code' => strtoupper((string) ($meta['provider_code'] ?? $item->code ?? '')),
                    'name' => (string) $item->title,
                    'location' => (string) ($item->subtitle ?? ($meta['location'] ?? 'Bangladesh')),
                    'color' => (string) ($meta['color'] ?? '#6A38C2'),
                    'icon' => (string) ($meta['icon'] ?? 'phone-portrait-outline'),
                    'currency' => strtoupper((string) ($meta['currency'] ?? 'BDT')),
                    'country_code' => strtoupper((string) ($meta['country_code'] ?? 'BD')),
                    'field_hint' => (string) ($meta['field_hint'] ?? ''),
                    'wallet_types' => ['Personal'],
                    'service_types' => $serviceTypes,
                    'quick_amounts' => collect((array) ($meta['quick_amounts'] ?? []))
                        ->map(fn ($value): float => round((float) $value, 2))
                        ->filter(fn (float $value): bool => $value > 0)
                        ->values()
                        ->all(),
                ];
            })
            ->filter(fn (array $row): bool => $row['id'] !== '' && $row['name'] !== '')
            ->keyBy('id');

        foreach ($defaults as $key => $item) {
            if (! $catalog->has($key)) {
                $catalog->put($key, $item);
            }
        }

        return $catalog->all();
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    public function educationInstitutionCatalog(): array
    {
        $defaults = [
            'du' => [
                'id' => 'du',
                'code' => 'DU',
                'name' => 'University of Dhaka',
                'location' => 'Dhaka',
                'color' => '#1D4ED8',
                'account_label' => 'Student ID',
                'account_placeholder' => 'Enter University of Dhaka student ID',
                'field_hint' => 'Use the official student ID issued by the institution.',
                'min_amount' => 500,
                'max_amount' => 150000,
                'fee_bdt' => 15,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Semester Fee', 'Hall Fee', 'Exam Fee'],
            ],
            'buet' => [
                'id' => 'buet',
                'code' => 'BUET',
                'name' => 'Bangladesh University of Engineering and Technology',
                'location' => 'Dhaka',
                'color' => '#0F766E',
                'account_label' => 'Student Roll',
                'account_placeholder' => 'Enter BUET student roll',
                'field_hint' => 'Enter the roll number used by the university finance office.',
                'min_amount' => 500,
                'max_amount' => 200000,
                'fee_bdt' => 20,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Term Fee', 'Hall Fee', 'Lab Fee'],
            ],
            'nsu' => [
                'id' => 'nsu',
                'code' => 'NSU',
                'name' => 'North South University',
                'location' => 'Dhaka',
                'color' => '#7C3AED',
                'account_label' => 'Student ID',
                'account_placeholder' => 'Enter NSU student ID',
                'field_hint' => 'Use the active NSU student ID for finance verification.',
                'min_amount' => 500,
                'max_amount' => 250000,
                'fee_bdt' => 20,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Admission', 'Lab Fee', 'Semester Fee'],
            ],
            'bracu' => [
                'id' => 'bracu',
                'code' => 'BRACU',
                'name' => 'BRAC University',
                'location' => 'Dhaka',
                'color' => '#F97316',
                'account_label' => 'Student ID',
                'account_placeholder' => 'Enter BRAC University student ID',
                'field_hint' => 'Enter the student ID exactly as shown in the student portal.',
                'min_amount' => 500,
                'max_amount' => 250000,
                'fee_bdt' => 20,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Admission', 'Library Fee', 'Semester Fee'],
            ],
            'ndc' => [
                'id' => 'ndc',
                'code' => 'NDC',
                'name' => 'Notre Dame College',
                'location' => 'Dhaka',
                'color' => '#DC2626',
                'account_label' => 'Student Roll',
                'account_placeholder' => 'Enter Notre Dame College roll number',
                'field_hint' => 'Use the student roll number assigned by the college office.',
                'min_amount' => 300,
                'max_amount' => 100000,
                'fee_bdt' => 10,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => false,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Admission', 'Exam Fee', 'Session Fee'],
            ],
            'cu' => [
                'id' => 'cu',
                'code' => 'CU',
                'name' => 'University of Chittagong',
                'location' => 'Chattogram',
                'color' => '#0891B2',
                'account_label' => 'Student ID',
                'account_placeholder' => 'Enter University of Chittagong student ID',
                'field_hint' => 'Use your registered student ID for education fee processing.',
                'min_amount' => 400,
                'max_amount' => 150000,
                'fee_bdt' => 15,
                'currency' => 'BDT',
                'country_code' => 'BD',
                'settlement_eta' => 'Processing within 2 hours',
                'supports_student_name' => true,
                'supports_program' => true,
                'supports_academic_session' => true,
                'fee_types' => ['Tuition', 'Hall Fee', 'Semester Fee', 'Exam Fee'],
            ],
        ];

        return $this->catalogItems('education', 'institution')
            ->reduce(function (array $carry, ServiceCatalogItem $item) use ($defaults): array {
                $meta = is_array($item->meta) ? $item->meta : [];
                $key = strtolower((string) ($item->code ?: ('edu-'.$item->id)));
                $metaCountry = strtoupper((string) ($meta['country_code'] ?? ''));
                if (! isset($defaults[$key]) && $metaCountry !== 'BD') {
                    return $carry;
                }
                $base = $defaults[$key] ?? [
                    'id' => $key,
                    'code' => strtoupper($key),
                    'name' => $item->title,
                    'location' => $item->subtitle ?: 'Bangladesh',
                    'color' => '#14B8A6',
                    'account_label' => 'Student ID',
                    'account_placeholder' => 'Enter student ID',
                    'field_hint' => 'Use the student reference issued by the institution.',
                    'min_amount' => 100,
                    'max_amount' => 150000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 2 hours',
                    'supports_student_name' => true,
                    'supports_program' => true,
                    'supports_academic_session' => true,
                    'fee_types' => ['Tuition'],
                ];

                $carry[$base['id']] = array_merge($base, [
                    'name' => $item->title ?: $base['name'],
                    'location' => $item->subtitle ?: $base['location'],
                    'color' => (string) ($meta['color'] ?? $base['color']),
                    'account_label' => (string) ($meta['account_label'] ?? $base['account_label']),
                    'account_placeholder' => (string) ($meta['account_placeholder'] ?? $base['account_placeholder']),
                    'field_hint' => (string) ($meta['field_hint'] ?? $base['field_hint']),
                    'min_amount' => (float) ($meta['min_amount'] ?? $base['min_amount']),
                    'max_amount' => (float) ($meta['max_amount'] ?? $base['max_amount']),
                    'fee_bdt' => (float) ($meta['fee_bdt'] ?? $base['fee_bdt']),
                    'currency' => strtoupper((string) ($meta['currency'] ?? $base['currency'])),
                    'country_code' => strtoupper((string) ($meta['country_code'] ?? $base['country_code'])),
                    'settlement_eta' => (string) ($meta['settlement_eta'] ?? $base['settlement_eta']),
                    'supports_student_name' => (bool) ($meta['supports_student_name'] ?? $base['supports_student_name']),
                    'supports_program' => (bool) ($meta['supports_program'] ?? $base['supports_program']),
                    'supports_academic_session' => (bool) ($meta['supports_academic_session'] ?? $base['supports_academic_session']),
                    'fee_types' => array_values(array_filter((array) ($meta['fee_types'] ?? $base['fee_types']))),
                ]);

                return $carry;
            }, $defaults);
    }
}
