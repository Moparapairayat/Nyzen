<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class HomeScreenSetting extends Model
{
    protected $fillable = [
        'wallet_card_title',
        'wallet_light_start',
        'wallet_light_mid',
        'wallet_light_end',
        'wallet_dark_start',
        'wallet_dark_mid',
        'wallet_dark_end',
        'quick_actions',
        'services',
        'banners',
        'offers',
        'feature_tiles',
        'is_active',
    ];

    protected function casts(): array
    {
        return [
            'quick_actions' => 'array',
            'services' => 'array',
            'banners' => 'array',
            'offers' => 'array',
            'feature_tiles' => 'array',
            'is_active' => 'boolean',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public static function defaultPayload(): array
    {
        return [
            'wallet_card_title' => 'Your wallet balance',
            'wallet_light_start' => '#4B2FA3',
            'wallet_light_mid' => '#6A38C2',
            'wallet_light_end' => '#A66BFF',
            'wallet_dark_start' => '#17123A',
            'wallet_dark_mid' => '#3F2B96',
            'wallet_dark_end' => '#8E44FF',
            'quick_actions' => [
                ['label' => 'Add Money', 'icon' => 'add-circle-outline', 'screen' => 'AddMoneyScreen', 'is_active' => true],
                ['label' => 'Send Money', 'icon' => 'send', 'screen' => 'SendMoneyScreen', 'is_active' => true],
                ['label' => 'Cash Out', 'icon' => 'cash-outline', 'screen' => 'CashOutScreen', 'is_active' => true],
                ['label' => 'Payment', 'icon' => 'card-outline', 'screen' => 'PaymentScreen', 'is_active' => true],
                ['label' => 'Request', 'icon' => 'hand-right-outline', 'screen' => 'RequestMoneyScreen', 'is_active' => true],
            ],
            'services' => [
                ['label' => 'Airtime', 'icon' => 'phone-portrait-outline', 'color' => '#5A3DCC', 'screen' => 'AirtimeRechargeScreen', 'is_active' => true],
                ['label' => 'Bank Account', 'icon' => 'business-outline', 'color' => '#8E44FF', 'screen' => 'BankAccountOpeningScreen', 'is_active' => true],
                ['label' => 'Card', 'icon' => 'card-outline', 'color' => '#6A38C2', 'screen' => 'VirtualCardsScreen', 'is_active' => true],
                ['label' => 'Crypto', 'icon' => 'diamond-outline', 'color' => '#3F2B96', 'screen' => 'CryptoScreen', 'is_active' => true],
                ['label' => 'Bank Transfer', 'icon' => 'swap-horizontal-outline', 'color' => '#4A63D6', 'screen' => 'BankTransferScreen', 'is_active' => true],
                ['label' => 'Bill Pay', 'icon' => 'receipt-outline', 'color' => '#7C5CE0', 'screen' => 'BillPayScreen', 'is_active' => true],
                ['label' => 'Education', 'icon' => 'school-outline', 'color' => '#A66BFF', 'screen' => 'EducationFeeScreen', 'is_active' => true],
                ['label' => 'Loan', 'icon' => 'cash-outline', 'color' => '#4E3B9A', 'screen' => 'LoanScreen', 'is_active' => true],
                ['label' => 'Remittance', 'icon' => 'globe-outline', 'color' => '#6E7CFF', 'screen' => 'RemittanceScreen', 'is_active' => true],
                ['label' => 'Investment', 'icon' => 'trending-up-outline', 'color' => '#7A52DB', 'screen' => 'InvestmentScreen', 'is_active' => true],
                ['label' => 'Microfinance', 'icon' => 'wallet-outline', 'color' => '#5639AF', 'screen' => 'MicroFinanceScreen', 'is_active' => true],
                ['label' => 'Savings', 'icon' => 'save-outline', 'color' => '#8C7BEE', 'screen' => 'SavingsScreen', 'is_active' => true],
                ['label' => 'MFS', 'icon' => 'phone-portrait-outline', 'color' => '#6750C8', 'screen' => 'MfsScreen', 'is_active' => true],
                ['label' => 'Donation', 'icon' => 'heart-outline', 'color' => '#9A78F0', 'screen' => 'DonationScreen', 'is_active' => true],
                ['label' => 'Gift Card', 'icon' => 'gift-outline', 'color' => '#5B4BC0', 'screen' => 'GiftScreen', 'is_active' => true],
            ],
            'banners' => [
                ['title' => 'Send money instantly', 'subtitle' => 'Transfer to any user in seconds.', 'badge' => '0% fee', 'action' => 'SendMoneyScreen', 'color_start' => '#5A3DCC', 'color_end' => '#8E44FF', 'is_active' => true],
                ['title' => 'Pay bills on time', 'subtitle' => 'Utilities, education, and more.', 'badge' => 'Cashback', 'action' => 'BillPayScreen', 'color_start' => '#3F2B96', 'color_end' => '#6A38C2', 'is_active' => true],
                ['title' => 'Top up your wallet', 'subtitle' => 'Add money from bank or card.', 'badge' => 'Instant', 'action' => 'AddMoneyScreen', 'color_start' => '#2F459F', 'color_end' => '#4A63D6', 'is_active' => true],
            ],
            'offers' => [
                ['discount_text' => '10% Discount', 'merchant' => 'Cafe House', 'description' => 'Enjoy 10% off on cafe payments today.', 'color' => '#8E44FF', 'is_active' => true],
                ['discount_text' => '5% Cashback', 'merchant' => 'Metro Transport', 'description' => 'Cashback on all transport ticket payments.', 'color' => '#6A38C2', 'is_active' => true],
                ['discount_text' => '15% Off', 'merchant' => 'Fresh Market', 'description' => 'Get 15% off grocery payments.', 'color' => '#4A63D6', 'is_active' => true],
            ],
            'feature_tiles' => [
                ['label' => 'My Offers', 'icon' => 'gift-outline', 'color' => '#8E44FF', 'screen' => 'MyOffersScreen', 'is_active' => true],
                ['label' => 'Coupons', 'icon' => 'pricetag-outline', 'color' => '#6A38C2', 'screen' => 'CouponsScreen', 'is_active' => true],
                ['label' => 'Rewards', 'icon' => 'trophy-outline', 'color' => '#4A63D6', 'screen' => 'RewardsScreen', 'is_active' => true],
            ],
            'is_active' => true,
        ];
    }

    public static function current(): self
    {
        $setting = static::query()
            ->where('is_active', true)
            ->latest('id')
            ->first();

        if (! $setting) {
            $setting = static::query()->latest('id')->first();
        }

        if ($setting) {
            return $setting;
        }

        return static::query()->create(static::defaultPayload());
    }

    /**
     * @return array<int, array<string, string>>
     */
    public function quickActions(): array
    {
        return $this->normalizeItems($this->quick_actions, ['label', 'icon', 'screen']);
    }

    /**
     * @return array<int, array<string, string>>
     */
    public function serviceItems(): array
    {
        return $this->normalizeItems($this->services, ['label', 'icon', 'color', 'screen']);
    }

    /**
     * @return array<int, array<string, string>>
     */
    public function bannerItems(): array
    {
        return $this->normalizeItems($this->banners, ['title', 'subtitle', 'badge', 'action', 'color_start', 'color_end']);
    }

    /**
     * @return array<int, array<string, string>>
     */
    public function offerItems(): array
    {
        return $this->normalizeItems($this->offers, ['discount_text', 'merchant', 'description', 'color']);
    }

    /**
     * @return array<int, array<string, string>>
     */
    public function featureTiles(): array
    {
        return $this->normalizeItems($this->feature_tiles, ['label', 'icon', 'color', 'screen']);
    }

    protected static function booted(): void
    {
        static::saving(function (HomeScreenSetting $setting): void {
            $setting->wallet_card_title = trim((string) $setting->wallet_card_title) ?: 'Your wallet balance';

            $setting->wallet_light_start = static::normalizeColor($setting->wallet_light_start, '#4B2FA3');
            $setting->wallet_light_mid = static::normalizeColor($setting->wallet_light_mid, '#6A38C2');
            $setting->wallet_light_end = static::normalizeColor($setting->wallet_light_end, '#A66BFF');
            $setting->wallet_dark_start = static::normalizeColor($setting->wallet_dark_start, '#17123A');
            $setting->wallet_dark_mid = static::normalizeColor($setting->wallet_dark_mid, '#3F2B96');
            $setting->wallet_dark_end = static::normalizeColor($setting->wallet_dark_end, '#8E44FF');

            $setting->quick_actions = static::sanitizePayloadList($setting->quick_actions);
            $setting->services = static::sanitizePayloadList($setting->services);
            $setting->banners = static::sanitizePayloadList($setting->banners);
            $setting->offers = static::sanitizePayloadList($setting->offers);
            $setting->feature_tiles = static::sanitizePayloadList($setting->feature_tiles);
        });
    }

    private static function normalizeColor(mixed $value, string $fallback): string
    {
        $candidate = strtoupper(trim((string) $value));

        return preg_match('/^#[0-9A-F]{6}$/', $candidate) === 1
            ? $candidate
            : $fallback;
    }

    /**
     * @return array<int, array<string, mixed>>
     */
    private static function sanitizePayloadList(mixed $value): array
    {
        if (! is_array($value)) {
            return [];
        }

        return collect($value)
            ->filter(static fn ($row) => is_array($row))
            ->map(function (array $row): array {
                return collect($row)
                    ->mapWithKeys(static function ($cell, $key): array {
                        if ($key === 'is_active') {
                            return [(string) $key => (bool) $cell];
                        }

                        return [(string) $key => trim((string) $cell)];
                    })
                    ->all();
            })
            ->values()
            ->all();
    }

    /**
     * @param  array<int, string>  $keys
     * @return array<int, array<string, string>>
     */
    private function normalizeItems(mixed $source, array $keys): array
    {
        if (! is_array($source)) {
            return [];
        }

        return collect($source)
            ->filter(static fn ($row) => is_array($row))
            ->filter(static fn (array $row) => ! array_key_exists('is_active', $row) || (bool) $row['is_active'])
            ->map(function (array $row) use ($keys): array {
                $mapped = [];
                foreach ($keys as $key) {
                    $mapped[$key] = trim((string) ($row[$key] ?? ''));
                }

                if (array_key_exists('color', $mapped)) {
                    $mapped['color'] = self::normalizeColor($mapped['color'], '#8E44FF');
                }
                if (array_key_exists('color_start', $mapped)) {
                    $mapped['color_start'] = self::normalizeColor($mapped['color_start'], '#5A3DCC');
                }
                if (array_key_exists('color_end', $mapped)) {
                    $mapped['color_end'] = self::normalizeColor($mapped['color_end'], '#8E44FF');
                }

                return $mapped;
            })
            ->filter(static function (array $row): bool {
                foreach ($row as $value) {
                    if ($value !== '') {
                        return true;
                    }
                }

                return false;
            })
            ->values()
            ->all();
    }
}
