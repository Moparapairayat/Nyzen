<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'donation')
            ->where('category', 'campaign')
            ->delete();

        $now = now();

        DB::table('service_catalog_items')->insert([
            [
                'module' => 'donation',
                'category' => 'campaign',
                'code' => 'global-relief-fund',
                'title' => 'Global Relief Fund',
                'subtitle' => 'Rapid response support for families affected by crises.',
                'meta' => json_encode([
                    'focus' => 'Emergency Relief',
                    'summary' => 'Help deliver emergency food, hygiene kits, and temporary shelter support.',
                    'organization_name' => 'NyZen Relief Network',
                    'currency' => 'USD',
                    'target_amount' => 250000,
                    'raised_amount' => 84250,
                    'donation_count' => 1284,
                    'beneficiary_count' => 9100,
                    'color' => '#EF4444',
                    'icon' => 'medkit-outline',
                    'verified' => true,
                    'country_scope' => 'Global',
                    'impact_unit' => 'relief pack',
                    'impact_ratio' => 15,
                    'min_amount' => 5,
                    'max_amount' => 5000,
                    'suggested_amounts' => [10, 25, 50, 100, 250],
                    'causes' => ['Emergency Relief', 'Food Support', 'Shelter Support'],
                    'featured' => true,
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'module' => 'donation',
                'category' => 'campaign',
                'code' => 'education-access-fund',
                'title' => 'Education Access Fund',
                'subtitle' => 'Keep children and young adults connected to safe learning pathways.',
                'meta' => json_encode([
                    'focus' => 'Education',
                    'summary' => 'Support tuition, digital learning access, books, and exam fees for students.',
                    'organization_name' => 'NyZen Education Trust',
                    'currency' => 'USD',
                    'target_amount' => 180000,
                    'raised_amount' => 62500,
                    'donation_count' => 906,
                    'beneficiary_count' => 4300,
                    'color' => '#2563EB',
                    'icon' => 'school-outline',
                    'verified' => true,
                    'country_scope' => 'Global',
                    'impact_unit' => 'student support month',
                    'impact_ratio' => 20,
                    'min_amount' => 5,
                    'max_amount' => 5000,
                    'suggested_amounts' => [10, 25, 50, 100, 200],
                    'causes' => ['Education Access', 'Books & Supplies', 'Exam Support'],
                    'featured' => true,
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'module' => 'donation',
                'category' => 'campaign',
                'code' => 'community-health-support',
                'title' => 'Community Health Support',
                'subtitle' => 'Strengthen access to preventive care and essential treatment.',
                'meta' => json_encode([
                    'focus' => 'Healthcare',
                    'summary' => 'Fund medicines, check-ups, maternal care, and community clinic support.',
                    'organization_name' => 'NyZen Health Access',
                    'currency' => 'USD',
                    'target_amount' => 150000,
                    'raised_amount' => 47120,
                    'donation_count' => 643,
                    'beneficiary_count' => 2600,
                    'color' => '#14B8A6',
                    'icon' => 'heart-outline',
                    'verified' => true,
                    'country_scope' => 'Global',
                    'impact_unit' => 'clinic visit',
                    'impact_ratio' => 12,
                    'min_amount' => 5,
                    'max_amount' => 5000,
                    'suggested_amounts' => [10, 20, 50, 75, 150],
                    'causes' => ['Healthcare Support', 'Medicine Access', 'Maternal Care'],
                    'featured' => false,
                ], JSON_UNESCAPED_UNICODE),
                'is_active' => true,
                'sort_order' => 3,
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ]);
    }

    public function down(): void
    {
        DB::table('service_catalog_items')
            ->where('module', 'donation')
            ->where('category', 'campaign')
            ->whereIn('code', [
                'global-relief-fund',
                'education-access-fund',
                'community-health-support',
            ])
            ->delete();

        $now = now();

        DB::table('service_catalog_items')->insert([
            [
                'module' => 'donation',
                'category' => 'campaign',
                'code' => 'don-1',
                'title' => 'Relief Fund',
                'subtitle' => null,
                'meta' => null,
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'module' => 'donation',
                'category' => 'campaign',
                'code' => 'don-2',
                'title' => 'Education Support',
                'subtitle' => null,
                'meta' => null,
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ]);
    }
};
