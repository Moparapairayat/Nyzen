<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class OneSignalService
{
    public function isConfigured(): bool
    {
        return trim((string) config('services.onesignal.app_id', '')) !== ''
            && trim((string) config('services.onesignal.api_key', '')) !== '';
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
            'app_id' => (string) config('services.onesignal.app_id'),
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
                'Authorization' => 'Key '.(string) config('services.onesignal.api_key'),
            ])
            ->post(
                rtrim((string) config('services.onesignal.base_url', 'https://api.onesignal.com'), '/')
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
