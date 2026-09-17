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
            if (! Schema::hasColumn('users', 'firstname')) {
                $table->string('firstname', 80)->nullable()->after('name');
            }
            if (! Schema::hasColumn('users', 'lastname')) {
                $table->string('lastname', 80)->nullable()->after('firstname');
            }
            if (! Schema::hasColumn('users', 'address')) {
                $table->string('address', 255)->nullable()->after('country_code');
            }
            if (! Schema::hasColumn('users', 'city')) {
                $table->string('city', 80)->nullable()->after('address');
            }
            if (! Schema::hasColumn('users', 'state')) {
                $table->string('state', 80)->nullable()->after('city');
            }
            if (! Schema::hasColumn('users', 'zip')) {
                $table->string('zip', 20)->nullable()->after('state');
            }
            if (! Schema::hasColumn('users', 'gender')) {
                $table->string('gender', 20)->nullable()->after('zip');
            }
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            foreach (['gender', 'zip', 'state', 'city', 'address', 'lastname', 'firstname'] as $column) {
                if (Schema::hasColumn('users', $column)) {
                    $table->dropColumn($column);
                }
            }
        });
    }
};
