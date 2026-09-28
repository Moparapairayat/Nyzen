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
    public function configured(): bool
    {
        return trim((string) config('services.whatsapp.gateway_url')) !== ''
            && strlen((string) config('services.whatsapp.gateway_token')) >= 32;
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
            $response = Http::withToken((string) config('services.whatsapp.gateway_token'))
                ->acceptJson()
                ->timeout(45)
                ->post(rtrim((string) config('services.whatsapp.gateway_url'), '/').'/send-otp', [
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
