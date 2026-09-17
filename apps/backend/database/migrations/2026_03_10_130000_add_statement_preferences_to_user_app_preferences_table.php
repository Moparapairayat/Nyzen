<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('user_app_preferences', function (Blueprint $table): void {
            $table->string('statement_email', 190)->nullable()->after('language');
            $table->boolean('statement_auto_send')->default(false)->after('statement_email');
            $table->string('statement_last_sent_period', 7)->nullable()->after('statement_auto_send');
        });
    }

    public function down(): void
    {
        Schema::table('user_app_preferences', function (Blueprint $table): void {
            $table->dropColumn([
                'statement_email',
                'statement_auto_send',
                'statement_last_sent_period',
            ]);
        });
    }
};
