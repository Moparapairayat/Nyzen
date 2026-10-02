<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * Two kinds of card: reloadable (topped up any time) and one-time (loaded once when made,
 * never topped up).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('virtual_cards', function (Blueprint $table): void {
            $table->string('kind', 20)->default('reloadable')->after('provider');
        });
    }

    public function down(): void
    {
        Schema::table('virtual_cards', function (Blueprint $table): void {
            $table->dropColumn('kind');
        });
    }
};
