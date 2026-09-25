<?php

namespace App\Services;

use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * The bill categories and billers the app offers, with their logos once they are set.
 */
final class BillPayCatalog
{
    /**
     * @return array<string, array<string, mixed>>
     */
    public function billPayCategoryCatalog(): array
    {
        return [
            'electricity' => [
                'id' => 'electricity',
                'name' => 'Electricity',
                'icon' => 'flash-outline',
                'color' => '#F97316',
                'description' => 'Postpaid and prepaid electricity bills in Bangladesh.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'gas' => [
                'id' => 'gas',
                'name' => 'Gas',
                'icon' => 'flame-outline',
                'color' => '#EF4444',
                'description' => 'Residential and commercial gas utility bills.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'water' => [
                'id' => 'water',
                'name' => 'Water',
                'icon' => 'water-outline',
                'color' => '#0EA5E9',
                'description' => 'Water and city utility bills.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'internet' => [
                'id' => 'internet',
                'name' => 'Internet',
                'icon' => 'wifi-outline',
                'color' => '#6366F1',
                'description' => 'Bangladesh ISP and broadband subscriptions.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'tv' => [
                'id' => 'tv',
                'name' => 'TV',
                'icon' => 'tv-outline',
                'color' => '#22C55E',
                'description' => 'DTH and TV subscription bills.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'government' => [
                'id' => 'government',
                'name' => 'Government fees',
                'icon' => 'document-text-outline',
                'color' => '#7C3AED',
                'description' => 'NID, passport, BRTA and land tax payments.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'insurance' => [
                'id' => 'insurance',
                'name' => 'Insurance',
                'icon' => 'shield-checkmark-outline',
                'color' => '#2563EB',
                'description' => 'Life and general insurance premiums.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
        ];
    }

    /**
     * @return array<string, list<array<string, mixed>>>
     */
    public function billPayBillerCatalog(): array
    {
        return [
            'electricity' => [
                [
                    'id' => 'dpdc',
                    'category' => 'electricity',
                    'name' => 'DPDC',
                    'code' => 'DPDC',
                    'account_label' => 'Consumer Number',
                    'account_placeholder' => 'Enter DPDC consumer number',
                    'field_hint' => 'Use the consumer number printed on your DPDC bill.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'desco',
                    'category' => 'electricity',
                    'name' => 'DESCO',
                    'code' => 'DESCO',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter DESCO customer number',
                    'field_hint' => 'Use your DESCO customer number exactly as printed.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'nesco',
                    'category' => 'electricity',
                    'name' => 'NESCO',
                    'code' => 'NESCO',
                    'account_label' => 'Consumer Number',
                    'account_placeholder' => 'Enter NESCO consumer number',
                    'field_hint' => 'Use the consumer number from your NESCO invoice.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'breb',
                    'category' => 'electricity',
                    'name' => 'BREB',
                    'code' => 'BREB',
                    'account_label' => 'Meter Number',
                    'account_placeholder' => 'Enter BREB meter number',
                    'field_hint' => 'Use the BREB meter number linked to your bill.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 12,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => true,
                ],
            ],
            'gas' => [
                [
                    'id' => 'titas',
                    'category' => 'gas',
                    'name' => 'Titas Gas',
                    'code' => 'TITAS',
                    'account_label' => 'Customer Code',
                    'account_placeholder' => 'Enter Titas customer code',
                    'field_hint' => 'Use the customer code printed on your Titas bill.',
                    'min_amount' => 100,
                    'max_amount' => 30000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'karnaphuli',
                    'category' => 'gas',
                    'name' => 'Karnaphuli Gas',
                    'code' => 'KGL',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter Karnaphuli customer number',
                    'field_hint' => 'Use the customer number shown on the gas bill.',
                    'min_amount' => 100,
                    'max_amount' => 30000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'bakhrabad',
                    'category' => 'gas',
                    'name' => 'Bakhrabad Gas',
                    'code' => 'BGL',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter Bakhrabad customer number',
                    'field_hint' => 'Use the customer number linked to your Bakhrabad account.',
                    'min_amount' => 100,
                    'max_amount' => 30000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
            ],
            'water' => [
                [
                    'id' => 'dhaka_wasa',
                    'category' => 'water',
                    'name' => 'Dhaka WASA',
                    'code' => 'DWASA',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter Dhaka WASA customer number',
                    'field_hint' => 'Use the WASA customer number from your utility invoice.',
                    'min_amount' => 50,
                    'max_amount' => 20000,
                    'fee_bdt' => 8,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'chattogram_wasa',
                    'category' => 'water',
                    'name' => 'Chattogram WASA',
                    'code' => 'CWASA',
                    'account_label' => 'Holding Number',
                    'account_placeholder' => 'Enter Chattogram WASA holding number',
                    'field_hint' => 'Use the holding or customer number from your bill.',
                    'min_amount' => 50,
                    'max_amount' => 20000,
                    'fee_bdt' => 8,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'khulna_wasa',
                    'category' => 'water',
                    'name' => 'Khulna WASA',
                    'code' => 'KWASA',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter Khulna WASA customer number',
                    'field_hint' => 'Use the customer number printed on your Khulna WASA bill.',
                    'min_amount' => 50,
                    'max_amount' => 20000,
                    'fee_bdt' => 8,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
            ],
            'internet' => [
                [
                    'id' => 'link3',
                    'category' => 'internet',
                    'name' => 'Link3',
                    'code' => 'LINK3',
                    'account_label' => 'Customer ID',
                    'account_placeholder' => 'Enter Link3 customer ID',
                    'field_hint' => 'Use the customer ID from your ISP invoice or app.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'amber_it',
                    'category' => 'internet',
                    'name' => 'Amber IT',
                    'code' => 'AMBERIT',
                    'account_label' => 'Customer ID',
                    'account_placeholder' => 'Enter Amber IT customer ID',
                    'field_hint' => 'Use your Amber IT customer ID exactly as issued.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'carnival',
                    'category' => 'internet',
                    'name' => 'Carnival Internet',
                    'code' => 'CARNIVAL',
                    'account_label' => 'Customer ID',
                    'account_placeholder' => 'Enter Carnival customer ID',
                    'field_hint' => 'Use the customer identifier shown on your Carnival invoice.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'dot_internet',
                    'category' => 'internet',
                    'name' => 'Dot Internet',
                    'code' => 'DOTINTERNET',
                    'account_label' => 'Subscriber ID',
                    'account_placeholder' => 'Enter Dot Internet subscriber ID',
                    'field_hint' => 'Use the subscriber ID from your Dot Internet account.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'btcl',
                    'category' => 'internet',
                    'name' => 'BTCL',
                    'code' => 'BTCL',
                    'account_label' => 'Phone or client number',
                    'account_placeholder' => 'Enter your BTCL client number',
                    'field_hint' => 'The client number printed on your BTCL bill.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'triangle',
                    'category' => 'internet',
                    'name' => 'Triangle Services',
                    'code' => 'TRIANGLE',
                    'account_label' => 'Customer ID',
                    'account_placeholder' => 'Enter Triangle customer ID',
                    'field_hint' => 'The customer ID from your Triangle invoice.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'adn_telecom',
                    'category' => 'internet',
                    'name' => 'ADN Telecom',
                    'code' => 'ADN',
                    'account_label' => 'Customer ID',
                    'account_placeholder' => 'Enter ADN customer ID',
                    'field_hint' => 'The customer ID from your ADN Telecom invoice.',
                    'min_amount' => 200,
                    'max_amount' => 20000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
            ],
            'tv' => [
                [
                    'id' => 'akash_dth',
                    'category' => 'tv',
                    'name' => 'Akash DTH',
                    'code' => 'AKASH',
                    'account_label' => 'Subscriber ID',
                    'account_placeholder' => 'Enter Akash subscriber ID',
                    'field_hint' => 'Use the Akash subscriber ID shown in your account.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 12,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'realvu',
                    'category' => 'tv',
                    'name' => 'RealVU',
                    'code' => 'REALVU',
                    'account_label' => 'Subscriber ID',
                    'account_placeholder' => 'Enter RealVU subscriber ID',
                    'field_hint' => 'Use the RealVU subscriber identifier from your invoice.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 12,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => false,
                ],
            ],
            'government' => [
                [
                    'id' => 'nid',
                    'category' => 'government',
                    'name' => 'NID Services',
                    'code' => 'NID',
                    'account_label' => 'NID number',
                    'account_placeholder' => 'Enter your 10 or 17 digit NID number',
                    'field_hint' => 'The number printed on your national ID card.',
                    'min_amount' => 50,
                    'max_amount' => 10000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 1 hour',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'passport',
                    'category' => 'government',
                    'name' => 'e-Passport fee',
                    'code' => 'EPP',
                    'account_label' => 'Application ID',
                    'account_placeholder' => 'Enter your e-passport application ID',
                    'field_hint' => 'The application ID on your e-passport slip.',
                    'min_amount' => 1000,
                    'max_amount' => 15000,
                    'fee_bdt' => 20,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 1 hour',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'brta',
                    'category' => 'government',
                    'name' => 'BRTA',
                    'code' => 'BRTA',
                    'account_label' => 'Vehicle registration number',
                    'account_placeholder' => 'Enter your vehicle registration number',
                    'field_hint' => 'As printed on your vehicle registration papers.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 20,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 1 hour',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'land_tax',
                    'category' => 'government',
                    'name' => 'Land development tax',
                    'code' => 'LDT',
                    'account_label' => 'Holding number',
                    'account_placeholder' => 'Enter your land holding number',
                    'field_hint' => 'The holding number on your land tax receipt.',
                    'min_amount' => 50,
                    'max_amount' => 50000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 1 hour',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
            ],
            'insurance' => [
                [
                    'id' => 'metlife',
                    'category' => 'insurance',
                    'name' => 'MetLife Bangladesh',
                    'code' => 'METLIFE',
                    'account_label' => 'Policy number',
                    'account_placeholder' => 'Enter your MetLife policy number',
                    'field_hint' => 'The policy number on your premium notice.',
                    'min_amount' => 500,
                    'max_amount' => 100000,
                    'fee_bdt' => 20,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 1 hour',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'green_delta',
                    'category' => 'insurance',
                    'name' => 'Green Delta Insurance',
                    'code' => 'GDIC',
                    'account_label' => 'Policy number',
                    'account_placeholder' => 'Enter your Green Delta policy number',
                    'field_hint' => 'The policy number on your premium notice.',
                    'min_amount' => 500,
                    'max_amount' => 100000,
                    'fee_bdt' => 20,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 1 hour',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'guardian_life',
                    'category' => 'insurance',
                    'name' => 'Guardian Life Insurance',
                    'code' => 'GLIL',
                    'account_label' => 'Policy number',
                    'account_placeholder' => 'Enter your Guardian Life policy number',
                    'field_hint' => 'The policy number on your premium notice.',
                    'min_amount' => 500,
                    'max_amount' => 100000,
                    'fee_bdt' => 20,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 1 hour',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'pragati_life',
                    'category' => 'insurance',
                    'name' => 'Pragati Life Insurance',
                    'code' => 'PLIL',
                    'account_label' => 'Policy number',
                    'account_placeholder' => 'Enter your Pragati Life policy number',
                    'field_hint' => 'The policy number on your premium notice.',
                    'min_amount' => 500,
                    'max_amount' => 100000,
                    'fee_bdt' => 20,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 1 hour',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    /**
     * Adds each biller's logo from config('bill_pay.logos'), or null until one is set.
     *
     * @param  array<string, array<int, array<string, mixed>>>  $catalog
     * @return array<string, array<int, array<string, mixed>>>
     */
    public function withBillerLogos(array $catalog): array
    {
        $logos = (array) config('bill_pay.logos', []);

        return array_map(
            fn (array $billers): array => array_map(
                fn (array $biller): array => $biller + ['logo_url' => $this->billerLogoUrl($logos[$biller['id'] ?? ''] ?? null)],
                $billers,
            ),
            $catalog,
        );
    }

    /** A biller logo is either a full URL, or a file we serve ourselves. */
    public function billerLogoUrl(mixed $value): ?string
    {
        $value = trim((string) $value);

        if ($value === '') {
            return null;
        }

        return Str::startsWith($value, ['http://', 'https://']) ? $value : asset($value);
    }

    public function resolveBillPayCategory(string $value): array
    {
        $normalized = Str::lower(trim($value));
        $categories = $this->billPayCategoryCatalog();

        foreach ($categories as $category) {
            $id = Str::lower(trim((string) ($category['id'] ?? '')));
            $name = Str::lower(trim((string) ($category['name'] ?? '')));
            if ($normalized !== '' && ($normalized === $id || $normalized === $name)) {
                return $category;
            }
        }

        throw ValidationException::withMessages([
            'category' => ['Selected bill category is not supported.'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<string, mixed>  $category
     * @return array<string, mixed>
     */
    public function resolveBillPayBiller(array $payload, array $category): array
    {
        $categoryId = (string) ($category['id'] ?? '');
        $billers = $this->billPayBillerCatalog()[$categoryId] ?? [];
        $billerId = Str::lower(trim((string) ($payload['biller_id'] ?? '')));
        $billerName = Str::lower(trim((string) ($payload['biller'] ?? '')));

        foreach ($billers as $biller) {
            $candidateId = Str::lower(trim((string) ($biller['id'] ?? '')));
            $candidateCode = Str::lower(trim((string) ($biller['code'] ?? '')));
            $candidateName = Str::lower(trim((string) ($biller['name'] ?? '')));

            if ($billerId !== '' && ($billerId === $candidateId || $billerId === $candidateCode || $billerId === $candidateName)) {
                return $biller;
            }

            if ($billerName !== '' && ($billerName === $candidateName || $billerName === $candidateId || $billerName === $candidateCode)) {
                return $biller;
            }
        }

        throw ValidationException::withMessages([
            'biller' => ['Selected Bangladesh biller is not available in this category.'],
        ]);
    }
}
