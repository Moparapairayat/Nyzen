<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Which phone each session and fingerprint key belongs to, so the device list can tell phones
 * apart and signing one out ends everything on it.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('personal_access_tokens', function (Blueprint $table): void {
            $table->string('install_id', 64)->nullable()->after('name');
            $table->string('device_name', 120)->nullable()->after('install_id');
            $table->string('platform', 16)->nullable()->after('device_name');
            $table->string('ip_address', 45)->nullable()->after('platform');
            $table->string('country_code', 2)->nullable()->after('ip_address');
            $table->index('install_id');
        });

        Schema::table('trusted_devices', function (Blueprint $table): void {
            $table->string('install_id', 64)->nullable()->after('device_id');
            $table->index('install_id');
        });
    }

    public function down(): void
    {
        Schema::table('trusted_devices', function (Blueprint $table): void {
            $table->dropIndex(['install_id']);
            $table->dropColumn('install_id');
        });

        Schema::table('personal_access_tokens', function (Blueprint $table): void {
            $table->dropIndex(['install_id']);
            $table->dropColumn(['install_id', 'device_name', 'platform', 'ip_address', 'country_code']);
        });
    }
};
