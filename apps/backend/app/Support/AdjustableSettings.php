<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The fees and limits the owner may change from the admin panel, each with the range it must stay
 * in. A saved value takes the place of the .env one at startup, so every part of the app that
 * reads the setting sees it without being changed itself.
 */
final class AdjustableSettings
{
    private const CACHE_KEY = 'admin-settings:v1';

    /**
     * config path => [group, label, type (money|percent|count|bool), min, max, help]
     *
     * @var array<string, array{0: string, 1: string, 2: string, 3?: float, 4?: float, 5?: string}>
     */
    public const DEFINITIONS = [
        'services.strowallet.card_issue_fee' => ['Reloadable cards', 'Card fee (USD)', 'money', 0, 50, 'ZiiroPay charges 2.50 USD + 2% of the first top-up.'],
        'services.strowallet.card_first_top_up' => ['Reloadable cards', 'Least first top-up (USD)', 'money', 1, 100, 'Stays on the card.'],
        'services.strowallet.card_fund_fee_fixed' => ['Reloadable cards', 'Top-up fee, fixed part (USD)', 'money', 0, 20, 'ZiiroPay charges 1.50 USD + 2%.'],
        'services.strowallet.card_fund_fee_percent' => ['Reloadable cards', 'Top-up fee, share (%)', 'percent', 0, 10, ''],
        'services.cards.max_per_customer' => ['Reloadable cards', 'Cards per customer', 'count', 1, 3, 'ZiiroPay allows 3 per email.'],
        'services.cards.one_time.enabled' => ['One-time cards', 'Offered', 'bool'],
        'services.cards.one_time.fee_fixed' => ['One-time cards', 'Card fee, fixed part (USD)', 'money', 0, 20, 'ZiiroPay charges 2.00 USD + 2%.'],
        'services.cards.one_time.fee_percent' => ['One-time cards', 'Card fee, share (%)', 'percent', 0, 10, ''],
        'services.cards.one_time.min_amount' => ['One-time cards', 'Least amount (USD)', 'money', 3, 100, 'ZiiroPay’s least is 3 USD.'],
        'services.cards.one_time.max_amount' => ['One-time cards', 'Most amount (USD)', 'money', 10, 5000, ''],
        'services.cards.one_time.max_per_customer' => ['One-time cards', 'Cards per customer', 'count', 1, 50, ''],
        'services.cards.float_alert_below' => ['Alerts', 'Warn when ZiiroPay holds less than (USD)', 'money', 0, 100000, ''],
        'services.strowallet.usdt.min_deposit' => ['USDT deposits', 'Least deposit credited by itself (USDT)', 'money', 1, 1000, 'Smaller ones wait for a person.'],
        'services.strowallet.usdt.review_above' => ['USDT deposits', 'Checked by a person above (USDT)', 'money', 50, 1000000, ''],
        'services.strowallet.usdt.fee_fixed' => ['USDT deposits', 'Deposit fee, fixed part (USDT)', 'money', 0, 20, 'ZiiroPay charges 0.20 USDT + 1.5%.'],
        'services.strowallet.usdt.fee_percent' => ['USDT deposits', 'Deposit fee, share (%)', 'percent', 0, 10, ''],
        'fx.spread_percent' => ['Foreign exchange (FX)', 'Exchange spread markup (%)', 'percent', 0, 20, 'NyZen margin applied over mid-market rate.'],
        'fx.manual_mode' => ['Foreign exchange (FX)', 'Manual exchange rate overrides', 'bool'],
        'fx.rates.bdt' => ['Foreign exchange (FX)', 'BDT manual rate per USD', 'money', 1, 500, 'Fixed BDT rate when manual overrides are enabled.'],
    ];

    /** Puts every saved value in place of its .env setting. */
    public static function apply(): void
    {
        foreach (self::saved() as $path => $value) {
            config([$path => $value]);
        }
    }

    /**
     * @return array<string, float|int|bool>
     */
    public static function saved(): array
    {
        try {
            return Cache::rememberForever(self::CACHE_KEY, function (): array {
                if (! Schema::hasTable('admin_settings')) {
                    return [];
                }
                $out = [];
                foreach (DB::table('admin_settings')->pluck('value', 'key') as $key => $value) {
                    if (isset(self::DEFINITIONS[$key])) {
                        $out[$key] = self::cast($key, (string) $value);
                    }
                }

                return $out;
            });
        } catch (\Throwable) {
            return []; // No database yet (first install): .env values stand.
        }
    }

    public static function forget(): void
    {
        Cache::forget(self::CACHE_KEY);
    }

    public static function cast(string $key, string $value): float|int|bool
    {
        return match (self::DEFINITIONS[$key][2] ?? 'money') {
            'bool' => in_array(strtolower($value), ['1', 'true', 'yes', 'on'], true),
            'count' => (int) $value,
            default => round((float) $value, 2),
        };
    }

    /** Whether a value is allowed for the key: right type, and inside its range. */
    public static function allows(string $key, mixed $value): bool
    {
        $definition = self::DEFINITIONS[$key] ?? null;
        if ($definition === null) {
            return false;
        }
        if ($definition[2] === 'bool') {
            return is_bool($value) || in_array($value, [0, 1, '0', '1'], true);
        }
        if (! is_numeric($value)) {
            return false;
        }

        return (float) $value >= (float) ($definition[3] ?? 0) && (float) $value <= (float) ($definition[4] ?? PHP_INT_MAX);
    }
}
