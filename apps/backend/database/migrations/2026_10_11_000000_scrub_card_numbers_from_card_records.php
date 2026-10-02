<?php

use App\Support\CardDataScrubber;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/*
 * Card numbers and security codes the card partner sent back were kept with the card's and its
 * transactions' records. They are taken out of every record already saved.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['virtual_cards', 'virtual_card_transactions'] as $table) {
            DB::table($table)->select(['id', 'meta'])->whereNotNull('meta')->orderBy('id')->chunkById(200, function ($rows) use ($table): void {
                foreach ($rows as $row) {
                    $meta = json_decode((string) $row->meta, true);
                    if (is_array($meta) && CardDataScrubber::holdsSecrets($meta)) {
                        DB::table($table)->where('id', $row->id)->update(['meta' => json_encode(CardDataScrubber::scrub($meta))]);
                    }
                }
            });
        }
    }

    public function down(): void
    {
        // What was taken out is gone for good.
    }
};
