<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::create('provider_settings', function (Blueprint $table) {
            $table->id();

            $table->boolean('didit_enabled')->default(true);
            $table->string('didit_api_key')->nullable();
            $table->string('didit_workflow_id', 120)->nullable();
            $table->string('didit_base_url', 255)->default('https://verification.didit.me');
            $table->string('didit_callback_url', 255)->nullable();
            $table->string('didit_callback_method', 40)->default('initiator');
            $table->string('didit_language', 10)->default('en');
            $table->boolean('didit_send_notification_emails')->default(false);
            $table->string('didit_webhook_secret', 255)->nullable();
            $table->unsignedSmallInteger('didit_timeout_seconds')->default(25);

            $table->boolean('strowallet_enabled')->default(true);
            $table->string('strowallet_public_key', 255)->nullable();
            $table->string('strowallet_secret_key', 255)->nullable();
            $table->string('strowallet_mode', 20)->default('live');
            $table->string('strowallet_card_type', 40)->default('visa');
            $table->string('strowallet_base_url', 255)->default('https://strowallet.com/api/bitvcard');
            $table->unsignedSmallInteger('strowallet_timeout_seconds')->default(25);
            $table->string('strowallet_create_card_endpoint', 255)->default('https://strowallet.com/api/bitvcard/create-card');
            $table->string('strowallet_card_details_endpoint', 255)->default('https://strowallet.com/api/bitvcard/fetch-card-detail');
            $table->string('strowallet_card_transactions_endpoint', 255)->default('https://strowallet.com/api/bitvcard/card-transactions');
            $table->string('strowallet_fund_card_endpoint', 255)->default('https://strowallet.com/api/bitvcard/fund-card');
            $table->string('strowallet_withdraw_card_endpoint', 255)->default('https://strowallet.com/api/bitvcard/card_withdraw');
            $table->string('strowallet_freeze_unfreeze_endpoint', 255)->default('https://strowallet.com/api/bitvcard/action/status');
            $table->string('strowallet_terminate_card_endpoint', 255)->default('https://strowallet.com/api/bitvcard/cards/terminate');
            $table->string('strowallet_terminate_action', 40)->default('terminate');

            $table->string('virtual_card_provider', 80)->default('strowallet');
            $table->string('physical_card_provider', 80)->default('coming_soon');
            $table->timestamps();
        });

        DB::table('provider_settings')->insert([
            'didit_enabled' => true,
            'didit_base_url' => 'https://verification.didit.me',
            'didit_callback_method' => 'initiator',
            'didit_language' => 'en',
            'didit_send_notification_emails' => false,
            'didit_timeout_seconds' => 25,
            'strowallet_enabled' => true,
            'strowallet_mode' => 'live',
            'strowallet_card_type' => 'visa',
            'strowallet_base_url' => 'https://strowallet.com/api/bitvcard',
            'strowallet_timeout_seconds' => 25,
            'strowallet_create_card_endpoint' => 'https://strowallet.com/api/bitvcard/create-card',
            'strowallet_card_details_endpoint' => 'https://strowallet.com/api/bitvcard/fetch-card-detail',
            'strowallet_card_transactions_endpoint' => 'https://strowallet.com/api/bitvcard/card-transactions',
            'strowallet_fund_card_endpoint' => 'https://strowallet.com/api/bitvcard/fund-card',
            'strowallet_withdraw_card_endpoint' => 'https://strowallet.com/api/bitvcard/card_withdraw',
            'strowallet_freeze_unfreeze_endpoint' => 'https://strowallet.com/api/bitvcard/action/status',
            'strowallet_terminate_card_endpoint' => 'https://strowallet.com/api/bitvcard/cards/terminate',
            'strowallet_terminate_action' => 'terminate',
            'virtual_card_provider' => 'strowallet',
            'physical_card_provider' => 'coming_soon',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('provider_settings');
    }
};
