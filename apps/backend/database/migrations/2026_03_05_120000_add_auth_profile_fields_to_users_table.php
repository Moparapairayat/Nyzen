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
        if (! Schema::hasColumn('users', 'username')) {
            Schema::table('users', function (Blueprint $table) {
                $table->string('username', 40)->nullable()->unique()->after('name');
            });
        }

        if (! Schema::hasColumn('users', 'transaction_pin')) {
            Schema::table('users', function (Blueprint $table) {
                $table->string('transaction_pin')->nullable()->after('password');
            });
        }
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        if (Schema::hasColumn('users', 'username')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropUnique('users_username_unique');
                $table->dropColumn('username');
            });
        }

        if (Schema::hasColumn('users', 'transaction_pin')) {
            Schema::table('users', function (Blueprint $table) {
                $table->dropColumn('transaction_pin');
            });
        }
    }
};
