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
        Schema::table('users', function (Blueprint $table): void {
            if (! Schema::hasColumn('users', 'wallet_id')) {
                $table->string('wallet_id', 24)
                    ->nullable()
                    ->after('phone')
                    ->unique();
            }

            if (! Schema::hasColumn('users', 'qr_nonce')) {
                $table->string('qr_nonce', 64)
                    ->nullable()
                    ->after('wallet_id');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            if (Schema::hasColumn('users', 'wallet_id')) {
                $table->dropUnique('users_wallet_id_unique');
                $table->dropColumn('wallet_id');
            }

            if (Schema::hasColumn('users', 'qr_nonce')) {
                $table->dropColumn('qr_nonce');
            }
        });
    }
};
