<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/*
 * Cash Out and Remittance are gone from the app. Their tables were dropped earlier; this takes
 * their buttons off the saved home screens, which still pointed at screens that no longer exist.
 */
return new class extends Migration
{
    private const SCREENS = ['CashOutScreen', 'RemittanceScreen'];

    public function up(): void
    {
        if (! Schema::hasTable('home_screen_settings')) {
            return;
        }

        foreach (DB::table('home_screen_settings')->get() as $row) {
            $changes = [];
            foreach (['quick_actions', 'services', 'feature_tiles'] as $column) {
                if (! property_exists($row, $column) || $row->{$column} === null) {
                    continue;
                }
                $items = json_decode((string) $row->{$column}, true);
                if (! is_array($items)) {
                    continue;
                }
                $kept = array_values(array_filter(
                    $items,
                    fn ($item) => ! (is_array($item) && in_array($item['screen'] ?? null, self::SCREENS, true)),
                ));
                if (count($kept) !== count($items)) {
                    $changes[$column] = json_encode($kept);
                }
            }
            if ($changes !== []) {
                DB::table('home_screen_settings')->where('id', $row->id)->update($changes);
            }
        }
    }

    public function down(): void
    {
        // The features are gone; there is nothing to put back.
    }
};
