<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * My Offers was removed from the product. Coupons (benefit_coupons) and
 * rewards are unaffected. Existing Home feature tiles pointing at the removed
 * screen are dropped so the app never navigates to it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('benefit_offer_user_states');
        Schema::dropIfExists('benefit_offers');

        if (Schema::hasTable('home_screen_settings') && Schema::hasColumn('home_screen_settings', 'feature_tiles')) {
            foreach (DB::table('home_screen_settings')->get(['id', 'feature_tiles']) as $row) {
                $tiles = json_decode((string) $row->feature_tiles, true);
                if (! is_array($tiles)) {
                    continue;
                }
                $kept = array_values(array_filter(
                    $tiles,
                    fn ($tile) => ! is_array($tile) || ($tile['screen'] ?? null) !== 'MyOffersScreen',
                ));
                DB::table('home_screen_settings')->where('id', $row->id)->update([
                    'feature_tiles' => json_encode($kept),
                ]);
            }
        }
    }

    public function down(): void
    {
        // Offer data cannot be restored; re-run the original benefit migrations if needed.
    }
};
