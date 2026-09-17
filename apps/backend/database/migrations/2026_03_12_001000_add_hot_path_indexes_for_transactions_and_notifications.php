<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('transactions')) {
            Schema::table('transactions', function (Blueprint $table) {
                $table->index(['user_id', 'created_at'], 'transactions_user_created_idx');
                $table->index(['user_id', 'type', 'created_at'], 'transactions_user_type_created_idx');
                $table->index(['status', 'created_at'], 'transactions_status_created_idx');
            });
        }

        if (Schema::hasTable('user_notifications')) {
            Schema::table('user_notifications', function (Blueprint $table) {
                $table->index(['user_id', 'created_at'], 'user_notifications_user_created_idx');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('user_notifications')) {
            Schema::table('user_notifications', function (Blueprint $table) {
                $table->dropIndex('user_notifications_user_created_idx');
            });
        }

        if (Schema::hasTable('transactions')) {
            Schema::table('transactions', function (Blueprint $table) {
                $table->dropIndex('transactions_user_created_idx');
                $table->dropIndex('transactions_user_type_created_idx');
                $table->dropIndex('transactions_status_created_idx');
            });
        }
    }
};
