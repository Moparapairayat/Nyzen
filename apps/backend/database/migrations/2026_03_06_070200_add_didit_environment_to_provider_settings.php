<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('provider_settings', function (Blueprint $table): void {
            if (! Schema::hasColumn('provider_settings', 'didit_environment')) {
                $table->string('didit_environment', 20)->default('live')->after('didit_enabled');
            }
        });
    }

    public function down(): void
    {
        Schema::table('provider_settings', function (Blueprint $table): void {
            $table->dropColumn(['didit_environment']);
        });
    }
};
