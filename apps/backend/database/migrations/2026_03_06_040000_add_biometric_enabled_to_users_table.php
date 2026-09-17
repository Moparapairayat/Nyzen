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
        if (! Schema::hasColumn('users', 'biometric_enabled')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->boolean('biometric_enabled')->default(false)->after('transaction_pin');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasColumn('users', 'biometric_enabled')) {
            Schema::table('users', function (Blueprint $table): void {
                $table->dropColumn('biometric_enabled');
            });
        }
    }
};
