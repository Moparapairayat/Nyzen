<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('user_app_preferences', function (Blueprint $table): void {
            if (! Schema::hasColumn('user_app_preferences', 'language')) {
                $table->string('language', 12)->default('en')->after('theme');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('user_app_preferences', function (Blueprint $table): void {
            if (Schema::hasColumn('user_app_preferences', 'language')) {
                $table->dropColumn('language');
            }
        });
    }
};
