<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('benefit_offers', function (Blueprint $table): void {
            if (! Schema::hasColumn('benefit_offers', 'badge')) {
                $table->string('badge', 60)->nullable()->after('image_url');
            }
            if (! Schema::hasColumn('benefit_offers', 'category')) {
                $table->string('category', 80)->nullable()->after('badge');
            }
            if (! Schema::hasColumn('benefit_offers', 'reward_text')) {
                $table->string('reward_text', 140)->nullable()->after('category');
            }
            if (! Schema::hasColumn('benefit_offers', 'channel')) {
                $table->string('channel', 80)->nullable()->after('reward_text');
            }
            if (! Schema::hasColumn('benefit_offers', 'terms')) {
                $table->text('terms')->nullable()->after('channel');
            }
            if (! Schema::hasColumn('benefit_offers', 'merchant_identifier')) {
                $table->string('merchant_identifier', 120)->nullable()->after('terms');
            }
            if (! Schema::hasColumn('benefit_offers', 'merchant_phone')) {
                $table->string('merchant_phone', 40)->nullable()->after('merchant_identifier');
            }
            if (! Schema::hasColumn('benefit_offers', 'min_spend_amount')) {
                $table->decimal('min_spend_amount', 12, 2)->nullable()->after('merchant_phone');
            }
            if (! Schema::hasColumn('benefit_offers', 'min_spend_currency')) {
                $table->string('min_spend_currency', 3)->nullable()->after('min_spend_amount');
            }
            if (! Schema::hasColumn('benefit_offers', 'discount_type')) {
                $table->string('discount_type', 20)->default('percent')->after('min_spend_currency');
            }
            if (! Schema::hasColumn('benefit_offers', 'max_discount')) {
                $table->decimal('max_discount', 12, 2)->nullable()->after('discount_type');
            }
            if (! Schema::hasColumn('benefit_offers', 'offer_code')) {
                $table->string('offer_code', 80)->nullable()->after('max_discount');
            }
            if (! Schema::hasColumn('benefit_offers', 'is_featured')) {
                $table->boolean('is_featured')->default(false)->after('offer_code');
            }
            if (! Schema::hasColumn('benefit_offers', 'usage_limit_per_user')) {
                $table->unsignedInteger('usage_limit_per_user')->nullable()->after('is_featured');
            }
            if (! Schema::hasColumn('benefit_offers', 'redemption_count')) {
                $table->unsignedInteger('redemption_count')->default(0)->after('usage_limit_per_user');
            }
            if (! Schema::hasColumn('benefit_offers', 'claim_required')) {
                $table->boolean('claim_required')->default(false)->after('redemption_count');
            }
        });

        if (! Schema::hasTable('benefit_offer_user_states')) {
            Schema::create('benefit_offer_user_states', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->foreignId('benefit_offer_id')->constrained('benefit_offers')->cascadeOnDelete();
                $table->boolean('is_saved')->default(false);
                $table->dateTime('saved_at')->nullable();
                $table->dateTime('claimed_at')->nullable();
                $table->string('claim_code', 80)->nullable();
                $table->unsignedInteger('redeem_count')->default(0);
                $table->dateTime('redeemed_at')->nullable();
                $table->string('last_payment_reference', 80)->nullable();
                $table->json('meta')->nullable();
                $table->timestamps();
                $table->unique(['user_id', 'benefit_offer_id'], 'benefit_offer_user_unique');
            });
        }

        $now = now();
        $offers = [
            [
                'title' => 'Everyday Dining Cashback',
                'merchant_name' => 'Dining Wallet Payments',
                'discount' => 10,
                'discount_text' => '10% Cashback',
                'description' => 'Save on restaurant and cafe payments made from your NyZen wallet.',
                'color' => '#F97316',
                'badge' => '10% Cashback',
                'category' => 'Dining',
                'reward_text' => 'Save up to USD 5 on eligible dining payments.',
                'channel' => 'In-app payment',
                'terms' => 'Valid on eligible NyZen wallet payments. Minimum spend applies. One redemption per user.',
                'merchant_identifier' => null,
                'merchant_phone' => null,
                'min_spend_amount' => 20,
                'min_spend_currency' => 'USD',
                'discount_type' => 'percent',
                'max_discount' => 5,
                'offer_code' => 'DINE10',
                'is_featured' => true,
                'usage_limit_per_user' => 1,
                'redemption_count' => 0,
                'claim_required' => false,
                'starts_at' => $now->copy()->subDay(),
                'ends_at' => $now->copy()->addDays(20),
                'is_active' => true,
                'sort_order' => 1,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'title' => 'Utility Bill Reward',
                'merchant_name' => 'Utility Payments',
                'discount' => 50,
                'discount_text' => 'Fee Waiver',
                'description' => 'Waive a portion of your next eligible bill payment fee.',
                'color' => '#14B8A6',
                'badge' => 'Fee Waiver',
                'category' => 'Bills',
                'reward_text' => 'Save up to BDT 50 on bill payments.',
                'channel' => 'In-app payment',
                'terms' => 'Valid on bill payments processed through NyZen wallet. Minimum spend applies.',
                'merchant_identifier' => null,
                'merchant_phone' => null,
                'min_spend_amount' => 500,
                'min_spend_currency' => 'BDT',
                'discount_type' => 'fixed',
                'max_discount' => 50,
                'offer_code' => 'BILL50',
                'is_featured' => true,
                'usage_limit_per_user' => 1,
                'redemption_count' => 0,
                'claim_required' => false,
                'starts_at' => $now->copy()->subDay(),
                'ends_at' => $now->copy()->addDays(14),
                'is_active' => true,
                'sort_order' => 2,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'title' => 'Online Shopping Boost',
                'merchant_name' => 'Online Wallet Checkout',
                'discount' => 7.5,
                'discount_text' => '7.5% Off',
                'description' => 'Extra savings on your next online checkout paid from NyZen.',
                'color' => '#6366F1',
                'badge' => 'Shopping Boost',
                'category' => 'Shopping',
                'reward_text' => 'Save up to USD 8 instantly.',
                'channel' => 'Online checkout',
                'terms' => 'Claim required before use. Valid on one eligible online payment.',
                'merchant_identifier' => null,
                'merchant_phone' => null,
                'min_spend_amount' => 35,
                'min_spend_currency' => 'USD',
                'discount_type' => 'percent',
                'max_discount' => 8,
                'offer_code' => 'SHOP75',
                'is_featured' => true,
                'usage_limit_per_user' => 1,
                'redemption_count' => 0,
                'claim_required' => true,
                'starts_at' => $now->copy()->subDay(),
                'ends_at' => $now->copy()->addDays(10),
                'is_active' => true,
                'sort_order' => 3,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'title' => 'Weekend Travel Saver',
                'merchant_name' => 'Travel Wallet Payments',
                'discount' => 12,
                'discount_text' => '12% Off',
                'description' => 'Weekend travel bookings get a stronger wallet discount.',
                'color' => '#0EA5E9',
                'badge' => 'Weekend Deal',
                'category' => 'Travel',
                'reward_text' => 'Save up to USD 10 on travel payments.',
                'channel' => 'In-app payment',
                'terms' => 'Valid for travel payments every Friday to Sunday. Minimum spend applies.',
                'merchant_identifier' => null,
                'merchant_phone' => null,
                'min_spend_amount' => 40,
                'min_spend_currency' => 'USD',
                'discount_type' => 'percent',
                'max_discount' => 10,
                'offer_code' => 'TRAVEL12',
                'is_featured' => false,
                'usage_limit_per_user' => 2,
                'redemption_count' => 0,
                'claim_required' => false,
                'starts_at' => $now->copy()->subDay(),
                'ends_at' => $now->copy()->addDays(30),
                'is_active' => true,
                'sort_order' => 4,
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ];

        foreach ($offers as $offer) {
            DB::table('benefit_offers')->updateOrInsert(
                ['title' => $offer['title']],
                $offer,
            );
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('benefit_offer_user_states')) {
            Schema::dropIfExists('benefit_offer_user_states');
        }

        Schema::table('benefit_offers', function (Blueprint $table): void {
            foreach ([
                'badge',
                'category',
                'reward_text',
                'channel',
                'terms',
                'merchant_identifier',
                'merchant_phone',
                'min_spend_amount',
                'min_spend_currency',
                'discount_type',
                'max_discount',
                'offer_code',
                'is_featured',
                'usage_limit_per_user',
                'redemption_count',
                'claim_required',
            ] as $column) {
                if (Schema::hasColumn('benefit_offers', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
