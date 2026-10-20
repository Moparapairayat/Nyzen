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
        'services.cards.issue_fee' => ['Cards', 'Card fee (USD)', 'money', 0, 50, 'ZiiroPay charges 2.50 USD + 2% of the first top-up.'],
        'services.cards.first_top_up' => ['Cards', 'Least first top-up (USD)', 'money', 1, 100, 'Stays on the card.'],
        'services.cards.fund_fee_fixed' => ['Cards', 'Top-up fee, fixed part (USD)', 'money', 0, 20, 'ZiiroPay charges 1.50 USD + 2%.'],
        'services.cards.fund_fee_percent' => ['Cards', 'Top-up fee, share (%)', 'percent', 0, 10, ''],
        'services.cards.max_per_customer' => ['Cards', 'Cards per customer', 'count', 1, 3, 'ZiiroPay allows 3 per email.'],
        'services.cards.float_alert_below' => ['Alerts', 'Warn when ZiiroPay holds less than (USD)', 'money', 0, 100000, ''],
        'services.usdt.min_deposit' => ['USDT deposits', 'Least deposit credited by itself (USDT)', 'money', 1, 1000, 'Smaller ones wait for a person.'],
        'services.usdt.review_above' => ['USDT deposits', 'Checked by a person above (USDT)', 'money', 50, 1000000, ''],
        'services.usdt.fee_fixed' => ['USDT deposits', 'Deposit fee, fixed part (USDT)', 'money', 0, 20, 'ZiiroPay charges nothing to receive: this is NyZen’s fee.'],
        'services.usdt.fee_percent' => ['USDT deposits', 'Deposit fee, share (%)', 'percent', 0, 10, ''],
        'services.usdt.send_fee_fixed' => ['USDT sends', 'Send fee, fixed part (USDT)', 'money', 0, 50, 'ZiiroPay takes 1.50 USDT on every send, on every network.'],
        'services.usdt.send_fee_percent' => ['USDT sends', 'Send fee, share (%)', 'percent', 0, 10, ''],
        'services.usdt.send_min' => ['USDT sends', 'Least send (USDT)', 'money', 1, 1000, ''],
        'services.usdt.send_review_above' => ['USDT sends', 'Checked by a person above (USDT)', 'money', 10, 1000000, ''],
        'services.usdt.send_daily_max' => ['USDT sends', 'Most one customer sends in 24 hours (USDT)', 'money', 10, 1000000, ''],
        'services.usdt.sweep_enabled' => ['USDT to the main account', 'Move NyZen’s part of the sub-accounts to the main account', 'bool'],
        'services.usdt.sweep_min' => ['USDT to the main account', 'Least moved at a time (USDT)', 'money', 5, 100000, 'Each move costs ZiiroPay’s 1.50 USDT.'],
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
