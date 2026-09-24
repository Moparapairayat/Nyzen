<?php

namespace App\Services;

use App\Models\User;
use App\Models\UserNotification;
use App\Models\UserNotificationSetting;
use Illuminate\Support\Carbon;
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
        $topic = $this->topicFor($category, $type, $meta);
        $channel = $this->topicChannel($settings, $topic);
        $wantsPush = ($options['send_push'] ?? $policy['push']) === true;
        $wantsEmail = ($options['send_email'] ?? $policy['email']) === true;
        if ($channel !== null) {
            // The person's own choice for this topic decides, within the global switches.
            $wantsPush = $wantsPush && $channel['push'];
            $wantsEmail = $channel['email'];
        }
        if ($wantsPush && $topic !== 'security' && $this->inQuietHours($settings)) {
            // It still lands in the in-app list; the phone just stays quiet.
            $wantsPush = false;
        }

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

        if ($wantsPush && (bool) $settings->push_enabled) {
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
            $wantsEmail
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
     * Which of the settings topics a notification belongs to, or null for general updates.
     *
     * @param  array<string, mixed>  $meta
     */
    public function topicFor(string $category, string $type, array $meta = []): ?string
    {
        if ($category === 'security' || in_array($type, ['login', 'password_updated', 'pin_updated'], true)) {
            return 'security';
        }
        if (str_starts_with($type, 'statement')) {
            return 'statements';
        }
        if (str_starts_with($type, 'request_')) {
            return 'requests';
        }
        if (str_contains($type, 'card') || isset($meta['card_id'])) {
            return 'cards';
        }
        if (in_array($category, ['offers', 'marketing', 'promo'], true)) {
            return 'offers';
        }
        if ($category === 'transactions') {
            return 'money';
        }

        return null;
    }

    /**
     * @return array{push:bool,email:bool}|null Null when the person has not chosen for this topic.
     */
    private function topicChannel(UserNotificationSetting $settings, ?string $topic): ?array
    {
        if ($topic === null) {
            return null;
        }
        $preferences = is_array($settings->preferences) ? $settings->preferences : [];
        $channel = $preferences['channels'][$topic] ?? null;
        if (! is_array($channel)) {
            return null;
        }

        return [
            'push' => $topic === 'security' ? true : (bool) ($channel['push'] ?? true),
            'email' => (bool) ($channel['email'] ?? false),
        ];
    }

    /** True when now falls inside the person's quiet hours, in their own time zone. */
    public function inQuietHours(UserNotificationSetting $settings, ?Carbon $at = null): bool
    {
        $preferences = is_array($settings->preferences) ? $settings->preferences : [];
        $quiet = $preferences['quiet_hours'] ?? null;
        if (! is_array($quiet) || ! ($quiet['enabled'] ?? false)) {
            return false;
        }

        try {
            $local = ($at ?? now())->copy()->setTimezone((string) ($quiet['tz'] ?? config('app.timezone', 'UTC')));
        } catch (Throwable) {
            $local = ($at ?? now())->copy();
        }

        $minutes = fn (string $value): int => ((int) substr($value, 0, 2)) * 60 + (int) substr($value, 3, 2);
        $now = $local->hour * 60 + $local->minute;
        $from = $minutes((string) ($quiet['from'] ?? '22:00'));
        $to = $minutes((string) ($quiet['to'] ?? '07:00'));

        if ($from === $to) {
            return false;
        }

        // A window like 22:00–07:00 wraps past midnight.
        return $from < $to ? ($now >= $from && $now < $to) : ($now >= $from || $now < $to);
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
