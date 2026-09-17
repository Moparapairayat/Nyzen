<?php

use App\Models\ServiceCatalogItem;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('reward_events')) {
            Schema::create('reward_events', function (Blueprint $table): void {
                $table->id();
                $table->foreignId('user_id')->constrained()->cascadeOnDelete();
                $table->foreignId('transaction_id')->nullable()->constrained('transactions')->nullOnDelete();
                $table->string('event_type', 24);
                $table->string('source_type', 40);
                $table->string('source_reference', 120)->nullable();
                $table->string('title', 160);
                $table->string('subtitle', 220)->nullable();
                $table->integer('points');
                $table->integer('remaining_points')->default(0);
                $table->string('status', 24)->default('active');
                $table->timestamp('expires_at')->nullable();
                $table->json('meta')->nullable();
                $table->timestamps();

                $table->index(['user_id', 'event_type']);
                $table->index(['user_id', 'status']);
                $table->index(['user_id', 'expires_at']);
                $table->index(['user_id', 'source_type', 'source_reference'], 'reward_events_source_index');
            });
        }

        $items = [
            [
                'category' => 'redeem_option',
                'code' => 'wallet-cashback-100',
                'title' => 'Wallet Cashback',
                'subtitle' => 'Convert 100 points into instant wallet cashback.',
                'sort_order' => 10,
                'meta' => [
                    'points' => 100,
                    'base_cash_value' => 1.00,
                    'base_currency' => 'USD',
                    'icon' => 'wallet-outline',
                ],
            ],
            [
                'category' => 'redeem_option',
                'code' => 'wallet-cashback-500',
                'title' => 'Bonus Cashback',
                'subtitle' => 'Redeem 500 points for a higher wallet cashback value.',
                'sort_order' => 20,
                'meta' => [
                    'points' => 500,
                    'base_cash_value' => 5.50,
                    'base_currency' => 'USD',
                    'icon' => 'sparkles-outline',
                ],
            ],
            [
                'category' => 'redeem_option',
                'code' => 'wallet-cashback-1000',
                'title' => 'Premium Cashback',
                'subtitle' => 'Redeem 1,000 points and credit your wallet instantly.',
                'sort_order' => 30,
                'meta' => [
                    'points' => 1000,
                    'base_cash_value' => 11.50,
                    'base_currency' => 'USD',
                    'icon' => 'gift-outline',
                ],
            ],
            [
                'category' => 'partner',
                'code' => 'daily-spend',
                'title' => 'Daily Spend Rewards',
                'subtitle' => 'Earn boosted points on eligible merchant checkout activity.',
                'sort_order' => 40,
                'meta' => [
                    'icon' => 'card-outline',
                    'subtitle' => 'Boosted points on wallet payments and card checkout.',
                ],
            ],
            [
                'category' => 'partner',
                'code' => 'bill-pay-boost',
                'title' => 'Bills & Utilities',
                'subtitle' => 'Utility and bill payments unlock extra reward points.',
                'sort_order' => 50,
                'meta' => [
                    'icon' => 'receipt-outline',
                    'subtitle' => 'Earn higher rewards on eligible bill payments.',
                ],
            ],
            [
                'category' => 'partner',
                'code' => 'gift-card-boost',
                'title' => 'Gift Card Rewards',
                'subtitle' => 'Purchasing gift cards earns additional reward points.',
                'sort_order' => 60,
                'meta' => [
                    'icon' => 'gift-outline',
                    'subtitle' => 'Gift cards and digital purchases can unlock boosted points.',
                ],
            ],
            [
                'category' => 'partner',
                'code' => 'impact-rewards',
                'title' => 'Impact Spending',
                'subtitle' => 'Donations and education payments also build reward balance.',
                'sort_order' => 70,
                'meta' => [
                    'icon' => 'heart-outline',
                    'subtitle' => 'Use NyZen for impact payments and still earn points.',
                ],
            ],
        ];

        foreach ($items as $item) {
            ServiceCatalogItem::query()->updateOrCreate(
                [
                    'module' => 'rewards',
                    'category' => $item['category'],
                    'code' => $item['code'],
                ],
                [
                    'title' => $item['title'],
                    'subtitle' => $item['subtitle'],
                    'meta' => $item['meta'],
                    'is_active' => true,
                    'sort_order' => $item['sort_order'],
                ],
            );
        }
    }

    public function down(): void
    {
        ServiceCatalogItem::query()
            ->where('module', 'rewards')
            ->delete();

        Schema::dropIfExists('reward_events');
    }
};
