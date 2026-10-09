<?php

namespace App\Models;

use App\Support\Encryption\EncryptedProviderSecret;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Schema;

class ProviderSetting extends Model
{
    protected $fillable = [
        'didit_enabled',
        'didit_environment',
        'didit_api_key',
        'didit_workflow_id',
        'didit_base_url',
        'didit_callback_url',
        'didit_callback_method',
        'didit_language',
        'didit_send_notification_emails',
        'didit_webhook_secret',
        'didit_timeout_seconds',
        'strowallet_enabled',
        'strowallet_public_key',
        'strowallet_secret_key',
        'strowallet_mode',
        'strowallet_card_type',
        'strowallet_base_url',
        'strowallet_timeout_seconds',
        'strowallet_create_card_endpoint',
        'strowallet_card_details_endpoint',
        'strowallet_card_transactions_endpoint',
        'strowallet_fund_card_endpoint',
        'strowallet_withdraw_card_endpoint',
        'strowallet_freeze_unfreeze_endpoint',
        'strowallet_terminate_card_endpoint',
        'strowallet_terminate_action',
        'virtual_card_provider',
        'physical_card_provider',
        'resend_enabled',
        'resend_api_key',
        'resend_from',
        'resend_url',
        'bkash_enabled',
        'bkash_base_url',
        'bkash_username',
        'bkash_password',
        'bkash_app_key',
        'bkash_app_secret',
        'bkash_timeout_seconds',
        'reloadly_enabled',
        'reloadly_client_id',
        'reloadly_client_secret',
        'reloadly_environment',
        'reloadly_auth_url',
        'reloadly_base_url',
        'reloadly_audience',
        'reloadly_timeout_seconds',
        'reloadly_sender_country_code',
        'reloadly_sender_phone',
        'reloadly_giftcards_enabled',
        'reloadly_giftcards_client_id',
        'reloadly_giftcards_client_secret',
        'reloadly_giftcards_environment',
        'reloadly_giftcards_auth_url',
        'reloadly_giftcards_base_url',
        'reloadly_giftcards_audience',
        'reloadly_giftcards_timeout_seconds',
    ];

    protected function casts(): array
    {
        return [
            'didit_api_key' => EncryptedProviderSecret::class,
            'didit_webhook_secret' => EncryptedProviderSecret::class,
            'strowallet_public_key' => EncryptedProviderSecret::class,
            'strowallet_secret_key' => EncryptedProviderSecret::class,
            'resend_api_key' => EncryptedProviderSecret::class,
            'bkash_password' => EncryptedProviderSecret::class,
            'bkash_app_key' => EncryptedProviderSecret::class,
            'bkash_app_secret' => EncryptedProviderSecret::class,
            'reloadly_client_id' => EncryptedProviderSecret::class,
            'reloadly_client_secret' => EncryptedProviderSecret::class,
            'reloadly_giftcards_client_id' => EncryptedProviderSecret::class,
            'reloadly_giftcards_client_secret' => EncryptedProviderSecret::class,
            'didit_enabled' => 'boolean',
            'didit_send_notification_emails' => 'boolean',
            'didit_timeout_seconds' => 'integer',
            'strowallet_enabled' => 'boolean',
            'strowallet_timeout_seconds' => 'integer',
            'resend_enabled' => 'boolean',
            'bkash_enabled' => 'boolean',
            'bkash_timeout_seconds' => 'integer',
            'reloadly_enabled' => 'boolean',
            'reloadly_timeout_seconds' => 'integer',
            'reloadly_giftcards_enabled' => 'boolean',
            'reloadly_giftcards_timeout_seconds' => 'integer',
        ];
    }

    public static function current(): self
    {
        $setting = static::query()->orderBy('id')->first();
        if ($setting) {
            return $setting;
        }

        $defaults = [
            'didit_enabled' => true,
            'didit_base_url' => 'https://verification.didit.me',
            'didit_callback_method' => 'initiator',
            'didit_language' => 'en',
            'didit_send_notification_emails' => false,
            'didit_timeout_seconds' => 25,
            'strowallet_enabled' => true,
            'strowallet_mode' => 'sandbox',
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
        ];

        $optionalDefaults = [
            'didit_environment' => 'sandbox',
            'resend_enabled' => true,
            'resend_from' => 'support@nyzen.one',
            'resend_url' => 'https://api.resend.com/emails',
            'bkash_enabled' => true,
            'bkash_timeout_seconds' => 25,
            'reloadly_enabled' => true,
            'reloadly_environment' => 'sandbox',
            'reloadly_auth_url' => 'https://auth.reloadly.com/oauth/token',
            'reloadly_base_url' => 'https://topups-sandbox.reloadly.com',
            'reloadly_audience' => 'https://topups-sandbox.reloadly.com',
            'reloadly_timeout_seconds' => 20,
            'reloadly_giftcards_enabled' => true,
            'reloadly_giftcards_environment' => 'sandbox',
            'reloadly_giftcards_auth_url' => 'https://auth.reloadly.com/oauth/token',
            'reloadly_giftcards_base_url' => 'https://giftcards-sandbox.reloadly.com',
            'reloadly_giftcards_audience' => 'https://giftcards-sandbox.reloadly.com',
            'reloadly_giftcards_timeout_seconds' => 20,
        ];

        foreach ($optionalDefaults as $column => $value) {
            if (Schema::hasColumn('provider_settings', $column)) {
                $defaults[$column] = $value;
            }
        }

        return static::query()->create($defaults);
    }

    public static function resolve(): ?self
    {
        try {
            if (! Schema::hasTable('provider_settings')) {
                return null;
            }

            return static::query()->orderBy('id')->first();
        } catch (\Throwable) {
            return null;
        }
    }
}
