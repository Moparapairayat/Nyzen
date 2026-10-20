<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/*
 * NyZen is in English only: the admin panel's and the app's language settings, which offered
 * Bangla, go.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasColumn('admins', 'locale')) {
            Schema::table('admins', fn (Blueprint $table) => $table->dropColumn('locale'));
        }
        if (Schema::hasColumn('user_app_preferences', 'language')) {
            Schema::table('user_app_preferences', fn (Blueprint $table) => $table->dropColumn('language'));
        }
    }

    public function down(): void
    {
        if (! Schema::hasColumn('admins', 'locale')) {
            Schema::table('admins', fn (Blueprint $table) => $table->string('locale', 5)->default('en')->after('role'));
        }
        if (! Schema::hasColumn('user_app_preferences', 'language')) {
            Schema::table('user_app_preferences', fn (Blueprint $table) => $table->string('language', 12)->default('en')->after('theme'));
        }
    }
};
