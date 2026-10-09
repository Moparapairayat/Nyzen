<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class OneSignalService
{
    public function isEnabled(): bool
    {
        $settings = \App\Models\ProviderSetting::resolve();
        if ($settings !== null && $settings->onesignal_enabled !== null) {
            return (bool) $settings->onesignal_enabled;
        }

        return (bool) config('services.onesignal.enabled', true);
    }

    public function appId(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->onesignal_app_id ?: config('services.onesignal.app_id', '')));
    }

    public function apiKey(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->onesignal_api_key ?: config('services.onesignal.api_key', '')));
    }

    public function baseUrl(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();

        return trim((string) ($settings?->onesignal_base_url ?: config('services.onesignal.base_url', 'https://api.onesignal.com')));
    }

    public function isConfigured(): bool
    {
        return $this->isEnabled() && $this->appId() !== '' && $this->apiKey() !== '';
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function sendToUser(User $user, string $title, string $message, array $data = []): bool
    {
        if (! $this->isConfigured()) {
            return false;
        }

        $externalId = trim((string) $user->id);
        if ($externalId === '') {
            return false;
        }

        $payload = [
            'app_id' => $this->appId(),
            'include_aliases' => [
                'external_id' => [$externalId],
            ],
            'target_channel' => 'push',
            'headings' => [
                'en' => $title,
            ],
            'contents' => [
                'en' => $message,
            ],
            'data' => $data,
        ];

        $response = Http::timeout((int) config('services.onesignal.timeout_seconds', 15))
            ->acceptJson()
            ->withHeaders([
                'Authorization' => 'Key '.$this->apiKey(),
            ])
            ->post(
                rtrim($this->baseUrl(), '/')
                    .'/notifications?c=push',
                $payload,
            );

        if ($response->successful()) {
            return true;
        }

        Log::warning('OneSignal push send failed', [
            'user_id' => $user->id,
            'status' => $response->status(),
            'body' => $response->body(),
            'title' => $title,
        ]);

        return false;
    }
}
