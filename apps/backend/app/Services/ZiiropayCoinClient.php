<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use RuntimeException;

/**
 * ZiiroPay's coin API (sub-accounts, addresses, history, sends), with our key and the mode it
 * runs in. Stablecoins can run live while cards are still tried in sandbox: USDT_MODE, or else
 * ZIIROPAY_MODE.
 */
class ZiiropayCoinClient
{
    private string $publicKey;

    private string $mode;

    public function __construct()
    {
        $this->publicKey = trim((string) config('services.ziiropay.public_key', ''));
        $mode = strtolower(trim((string) (
            config('services.usdt.mode') ?: config('services.ziiropay.mode', 'live')
        )));
        $this->mode = in_array($mode, ['sandbox', 'test'], true) ? 'sandbox' : 'live';
    }

    public function isConfigured(): bool
    {
        return $this->publicKey !== '';
    }

    /** sandbox | live */
    public function mode(): string
    {
        return $this->mode;
    }

    /**
     * One call, with our key and the mode (which ZiiroPay accepts as sandbox or live). A refusal
     * or an unreadable answer is thrown with $failMessage, the words a customer may see; what is
     * logged leaves the customer's details out. No answer at all is thrown as
     * ZiiropayUnreachable, since then nobody knows whether ZiiroPay acted on it.
     *
     * @param  array<string, mixed>  $params
     * @return array<string, mixed>
     */
    public function call(string $method, string $path, array $params, string $operation, ?User $user = null, string $failMessage = 'We couldn’t make your USDT address just now. Try again in a moment.'): array
    {
        if (! $this->isConfigured()) {
            throw new RuntimeException('USDT is not available right now.');
        }
        $url = rtrim((string) config('services.ziiropay.base_url', 'https://ziiropay.com/api'), '/').'/'.$path;
        $params = ['public_key' => $this->publicKey, 'mode' => $this->mode] + $params;
        $request = Http::timeout(30)->acceptJson()->asJson()->withoutRedirecting();

        try {
            $response = $method === 'GET' ? $request->get($url, $params) : $request->post($url, $params);
        } catch (\Throwable $e) {
            throw new ZiiropayUnreachable("ZiiroPay could not be reached to {$operation}.", 0, $e);
        }

        $payload = $response->json();
        if (! $response->successful() || ! is_array($payload) || ($payload['success'] ?? true) === false) {
            $message = is_array($payload) ? $payload['message'] ?? '' : '';
            $message = is_array($message) ? implode(' ', array_map('strval', Arr::flatten($message))) : (string) $message;
            Log::error("ZiiroPay could not {$operation}", ['user_id' => $user?->id, 'path' => $path, 'mode' => $this->mode, 'status' => $response->status(), 'message' => mb_substr($message, 0, 300)]);
            if ($response->serverError()) {
                // A 5xx may come after the work was done: as unsure as no answer.
                throw new ZiiropayUnreachable($failMessage);
            }

            throw new ZiiropayRefused($failMessage, mb_substr($message, 0, 190));
        }

        return $payload;
    }
}
