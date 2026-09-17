<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserNotification;
use App\Models\UserNotificationSetting;
use Illuminate\Support\Facades\Log;
use Throwable;

class UserNotificationService
{
    public function __construct(
        private readonly OneSignalService $oneSignal,
        private readonly ResendMailService $mailService,
    ) {}

    /**
     * @param  array<string, mixed>  $meta
     * @param  array<string, mixed>  $options
     */
    public function notify(
        User $user,
        string $title,
        string $message,
        array $meta = [],
        array $options = [],
    ): ?UserNotification {
        $settings = $this->settingsFor($user);
        $category = strtolower(trim((string) ($options['category'] ?? $meta['category'] ?? 'system')));
        $type = strtolower(trim((string) ($options['type'] ?? $meta['type'] ?? 'generic')));

        if (! $this->categoryEnabled($settings, $category, $type)) {
            return null;
        }

        $policy = $this->channelPolicy($category, $type);

        $payloadMeta = array_merge($meta, [
            'category' => $category,
            'type' => $type,
        ]);

        $notification = null;
        if (($options['send_in_app'] ?? $policy['in_app']) === true) {
            $notification = UserNotification::query()->create([
                'user_id' => $user->id,
                'title' => $title,
                'message' => $message,
                'meta' => $payloadMeta,
            ]);
        }

        if (($options['send_push'] ?? $policy['push']) === true && (bool) $settings->push_enabled) {
            try {
                $this->oneSignal->sendToUser($user, $title, $message, $payloadMeta);
            } catch (Throwable $exception) {
                Log::warning('Push notification dispatch failed', [
                    'user_id' => $user->id,
                    'title' => $title,
                    'error' => $exception->getMessage(),
                ]);
            }
        }

        if (
            ($options['send_email'] ?? $policy['email']) === true
            && (bool) $settings->email_enabled
            && trim((string) $user->email) !== ''
        ) {
            try {
                $this->mailService->sendAppNotification(
                    $user->email,
                    trim((string) ($options['email_subject'] ?? $title)) ?: $title,
                    $title,
                    $message,
                    $this->emailDetailsFromMeta($payloadMeta),
                );
            } catch (Throwable $exception) {
                Log::warning('Email notification dispatch failed', [
                    'user_id' => $user->id,
                    'title' => $title,
                    'error' => $exception->getMessage(),
                ]);
            }
        }

        return $notification;
    }

    public function settingsFor(User $user): UserNotificationSetting
    {
        return UserNotificationSetting::query()->firstOrCreate(
            ['user_id' => $user->id],
            [
                'push_enabled' => true,
                'email_enabled' => true,
                'sms_enabled' => false,
                'marketing_enabled' => true,
                'login_alerts' => true,
                'transaction_alerts' => true,
                'promo_alerts' => false,
            ],
        );
    }

    private function categoryEnabled(UserNotificationSetting $settings, string $category, string $type): bool
    {
        if ($category === 'transactions') {
            return (bool) $settings->transaction_alerts;
        }

        if ($category === 'offers' || $category === 'marketing' || $category === 'promo') {
            return (bool) $settings->promo_alerts && (bool) $settings->marketing_enabled;
        }

        if ($category === 'security' || $type === 'login') {
            return (bool) $settings->login_alerts;
        }

        return true;
    }

    /**
     * @return array{in_app:bool,push:bool,email:bool}
     */
    private function channelPolicy(string $category, string $type): array
    {
        if ($category === 'transactions') {
            return [
                'in_app' => true,
                'push' => true,
                'email' => false,
            ];
        }

        if ($category === 'offers' || $category === 'marketing' || $category === 'promo') {
            return [
                'in_app' => true,
                'push' => true,
                'email' => false,
            ];
        }

        if ($category === 'security') {
            $emailEnabled = in_array($type, ['password_updated', 'pin_updated'], true);

            return [
                'in_app' => true,
                'push' => true,
                'email' => $emailEnabled,
            ];
        }

        return match ($type) {
            'welcome' => ['in_app' => true, 'push' => true, 'email' => false],
            'privacy_data_export' => ['in_app' => true, 'push' => false, 'email' => true],
            'kyc_approved', 'kyc_rejected' => ['in_app' => true, 'push' => true, 'email' => true],
            'kyc_under_review' => ['in_app' => true, 'push' => true, 'email' => false],
            'kyc_escalated' => ['in_app' => true, 'push' => true, 'email' => true],
            'virtual_card_created', 'virtual_card_canceled', 'virtual_card_limit_upgraded' => [
                'in_app' => true,
                'push' => true,
                'email' => true,
            ],
            'virtual_card_frozen', 'virtual_card_unfrozen' => [
                'in_app' => true,
                'push' => true,
                'email' => false,
            ],
            default => ['in_app' => true, 'push' => false, 'email' => false],
        };
    }

    /**
     * @param  array<string, mixed>  $meta
     * @return array<string, string>
     */
    private function emailDetailsFromMeta(array $meta): array
    {
        $details = [];

        if (isset($meta['reference'])) {
            $details['Reference'] = (string) $meta['reference'];
        }

        if (isset($meta['amount'], $meta['currency'])) {
            $details['Amount'] = number_format((float) $meta['amount'], 2, '.', '').' '.strtoupper((string) $meta['currency']);
        }

        if (isset($meta['status'])) {
            $details['Status'] = strtoupper((string) $meta['status']);
        }

        if (isset($meta['type'])) {
            $details['Type'] = str_replace('_', ' ', ucfirst((string) $meta['type']));
        }

        return $details;
    }
}
