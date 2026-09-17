<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('benefit_coupons', function (Blueprint $table): void {
            if (! Schema::hasColumn('benefit_coupons', 'badge')) {
                $table->string('badge', 60)->nullable()->after('description');
            }
            if (! Schema::hasColumn('benefit_coupons', 'category')) {
                $table->string('category', 80)->nullable()->after('badge');
            }
            if (! Schema::hasColumn('benefit_coupons', 'reward_text')) {
                $table->string('reward_text', 160)->nullable()->after('category');
            }
            if (! Schema::hasColumn('benefit_coupons', 'channel')) {
                $table->string('channel', 80)->nullable()->after('reward_text');
            }
            if (! Schema::hasColumn('benefit_coupons', 'terms')) {
                $table->text('terms')->nullable()->after('channel');
            }
            if (! Schema::hasColumn('benefit_coupons', 'color')) {
                $table->string('color', 12)->default('#6A38C2')->after('terms');
            }
            if (! Schema::hasColumn('benefit_coupons', 'partner_name')) {
                $table->string('partner_name', 120)->nullable()->after('color');
            }
            if (! Schema::hasColumn('benefit_coupons', 'usage_limit_per_user')) {
                $table->unsignedInteger('usage_limit_per_user')->nullable()->after('usage_limit');
            }
            if (! Schema::hasColumn('benefit_coupons', 'is_featured')) {
                $table->boolean('is_featured')->default(false)->after('usage_count');
            }
            if (! Schema::hasColumn('benefit_coupons', 'sort_order')) {
                $table->unsignedInteger('sort_order')->default(0)->after('is_featured');
            }
        });

        if (! Schema::hasTable('benefit_coupon_user_states')) {
            Schema::create('benefit_coupon_user_states', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->foreignId('benefit_coupon_id')->constrained('benefit_coupons')->cascadeOnDelete();
                $table->boolean('is_saved')->default(false);
                $table->dateTime('saved_at')->nullable();
                $table->unsignedInteger('redeem_count')->default(0);
                $table->dateTime('redeemed_at')->nullable();
                $table->string('last_payment_reference', 80)->nullable();
                $table->decimal('last_discount_amount', 12, 2)->nullable();
                $table->json('meta')->nullable();
                $table->timestamps();
                $table->unique(['user_id', 'benefit_coupon_id'], 'benefit_coupon_user_unique');
            });
        }

        $now = now();
        $coupons = [
            [
                'coupon_code' => 'SAVE10',
                'title' => 'Everyday Payment Saver',
                'description' => 'Use this coupon on eligible wallet payments to reduce your checkout amount.',
                'badge' => '10% Off',
                'category' => 'Payments',
                'reward_text' => 'Save up to USD 5 on wallet payments.',
                'channel' => 'Wallet payment',
                'terms' => 'Valid on eligible NyZen wallet payments. Minimum spend applies. One use per user.',
                'color' => '#6A38C2',
                'partner_name' => 'NyZen Pay',
                'discount_type' => 'percent',
                'discount_value' => 10,
                'min_amount' => 20,
                'max_discount' => 5,
                'usage_limit' => null,
                'usage_limit_per_user' => 1,
                'usage_count' => 0,
                'is_featured' => true,
                'sort_order' => 1,
                'starts_at' => $now->copy()->subDay(),
                'ends_at' => $now->copy()->addDays(15),
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'coupon_code' => 'BILL50',
                'title' => 'Utility Bill Voucher',
                'description' => 'Reduce your next eligible bill payment instantly.',
                'badge' => 'BDT 50 Off',
                'category' => 'Bills',
                'reward_text' => 'Save BDT 50 on bill payments.',
                'channel' => 'Bill payment',
                'terms' => 'Valid on eligible bill payments. Minimum spend applies. One use per user.',
                'color' => '#14B8A6',
                'partner_name' => 'NyZen Bills',
                'discount_type' => 'fixed',
                'discount_value' => 50,
                'min_amount' => 500,
                'max_discount' => 50,
                'usage_limit' => null,
                'usage_limit_per_user' => 1,
                'usage_count' => 0,
                'is_featured' => true,
                'sort_order' => 2,
                'starts_at' => $now->copy()->subDay(),
                'ends_at' => $now->copy()->addDays(10),
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'coupon_code' => 'FOOD20',
                'title' => 'Dining Weekend Coupon',
                'description' => 'Save more on your next dining wallet payment.',
                'badge' => '20% Off',
                'category' => 'Dining',
                'reward_text' => 'Save up to USD 8 on dining.',
                'channel' => 'Wallet payment',
                'terms' => 'Valid on eligible dining payments. Minimum spend applies. Two uses per user.',
                'color' => '#F97316',
                'partner_name' => 'Dining Wallet Payments',
                'discount_type' => 'percent',
                'discount_value' => 20,
                'min_amount' => 25,
                'max_discount' => 8,
                'usage_limit' => null,
                'usage_limit_per_user' => 2,
                'usage_count' => 0,
                'is_featured' => false,
                'sort_order' => 3,
                'starts_at' => $now->copy()->subDay(),
                'ends_at' => $now->copy()->addDays(6),
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
            [
                'coupon_code' => 'TRAVEL12',
                'title' => 'Travel Checkout Coupon',
                'description' => 'Use this coupon on travel and booking related payments.',
                'badge' => '12% Off',
                'category' => 'Travel',
                'reward_text' => 'Save up to USD 10 on travel checkout.',
                'channel' => 'Online checkout',
                'terms' => 'Valid on eligible travel checkout payments. Minimum spend applies.',
                'color' => '#0EA5E9',
                'partner_name' => 'Travel Wallet Payments',
                'discount_type' => 'percent',
                'discount_value' => 12,
                'min_amount' => 40,
                'max_discount' => 10,
                'usage_limit' => null,
                'usage_limit_per_user' => 1,
                'usage_count' => 0,
                'is_featured' => false,
                'sort_order' => 4,
                'starts_at' => $now->copy()->subDay(),
                'ends_at' => $now->copy()->addDays(30),
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ],
        ];

        foreach ($coupons as $coupon) {
            DB::table('benefit_coupons')->updateOrInsert(
                ['coupon_code' => $coupon['coupon_code']],
                $coupon,
            );
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('benefit_coupon_user_states')) {
            Schema::dropIfExists('benefit_coupon_user_states');
        }

        Schema::table('benefit_coupons', function (Blueprint $table): void {
            foreach ([
                'badge',
                'category',
                'reward_text',
                'channel',
                'terms',
                'color',
                'partner_name',
                'usage_limit_per_user',
                'is_featured',
                'sort_order',
            ] as $column) {
                if (Schema::hasColumn('benefit_coupons', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
