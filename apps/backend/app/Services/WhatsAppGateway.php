<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Throwable;

/**
 * Sends one-time codes over WhatsApp through NyZen's own gateway (apps/wa-gateway), which is
 * linked to a WhatsApp number. The gateway writes the message itself; this only passes the
 * number and the code.
 */
class WhatsAppGateway
{
    public function isEnabled(): bool
    {
        $settings = \App\Models\ProviderSetting::resolve();
        if ($settings !== null && ! empty($settings->whatsapp_gateway_token)) {
            return (bool) $settings->whatsapp_enabled;
        }

        return true;
    }

    public function gatewayUrl(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();
        if (! empty($settings?->whatsapp_gateway_token) && ! empty($settings?->whatsapp_gateway_url)) {
            return trim((string) $settings->whatsapp_gateway_url);
        }

        return trim((string) config('services.whatsapp.gateway_url', 'http://127.0.0.1:3001'));
    }

    public function gatewayToken(): string
    {
        $settings = \App\Models\ProviderSetting::resolve();
        if (! empty($settings?->whatsapp_gateway_token)) {
            return trim((string) $settings->whatsapp_gateway_token);
        }

        return trim((string) config('services.whatsapp.gateway_token', ''));
    }

    public static function requireMobileOtp(): bool
    {
        $settings = \App\Models\ProviderSetting::resolve();
        if ($settings !== null && ! empty($settings->whatsapp_gateway_token)) {
            return (bool) $settings->whatsapp_require_otp;
        }

        return (bool) config('services.whatsapp.require_mobile_otp', true);
    }

    public static function dailyCap(): int
    {
        $settings = \App\Models\ProviderSetting::resolve();
        if ($settings !== null && ! empty($settings->whatsapp_gateway_token)) {
            return (int) $settings->whatsapp_daily_cap;
        }

        return (int) config('services.whatsapp.daily_cap', 500);
    }

    public function configured(): bool
    {
        return $this->isEnabled()
            && $this->gatewayUrl() !== ''
            && strlen($this->gatewayToken()) >= 32;
    }

    /**
     * @param  string  $phone  international number, with or without the plus: +8801712345678
     *
     * @throws WhatsAppSendFailed with a reason: not_configured, not_on_whatsapp, busy or unavailable
     */
    public function sendOtp(string $phone, string $code, int $minutes): void
    {
        if (! $this->configured()) {
            throw new WhatsAppSendFailed('not_configured');
        }

        try {
            $response = Http::withToken($this->gatewayToken())
                ->acceptJson()
                ->timeout(45)
                ->post(rtrim($this->gatewayUrl(), '/').'/send-otp', [
                    'phone' => preg_replace('/\D+/', '', $phone),
                    'code' => $code,
                    'minutes' => $minutes,
                ]);
        } catch (Throwable) {
            throw new WhatsAppSendFailed('unavailable');
        }

        if ($response->successful()) {
            return;
        }

        throw new WhatsAppSendFailed(match (true) {
            $response->json('error') === 'not_on_whatsapp' => 'not_on_whatsapp',
            $response->status() === 429 => 'busy',
            default => 'unavailable',
        });
    }
}
