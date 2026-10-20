<?php

namespace App\Http\Controllers\Api\AddMoney;

use App\Http\Controllers\Api\Concerns\ManagesAddMoneyIntents;
use App\Http\Controllers\Controller;
use App\Models\AddMoneyIntent;
use App\Models\User;
use App\Services\BkashPaymentService;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

/**
 * Where bKash sends people back and calls in with payment results.
 */
class AddMoneyGatewayController extends Controller
{
    use ManagesAddMoneyIntents;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly BkashPaymentService $bkashPayments,
    ) {}

    public function addMoneyWebhook(Request $request): JsonResponse
    {
        $this->assertAddMoneyWebhookSecret($request);

        $validated = $request->validate([
            'intent_id' => ['required', 'string', 'max:80'],
            'status' => ['required', 'string', 'max:40'],
            'provider_reference' => ['nullable', 'string', 'max:120'],
            'amount' => ['nullable', 'numeric', 'min:0.01'],
            'currency' => ['nullable', 'string', 'between:3,4'],
            'payload' => ['nullable', 'array'],
        ]);

        $intent = AddMoneyIntent::query()
            ->where('intent_id', trim((string) $validated['intent_id']))
            ->first();

        if (! $intent instanceof AddMoneyIntent) {
            return response()->json([
                'message' => 'Webhook accepted. Intent not found.',
            ], 202);
        }

        // bKash top-ups are confirmed only by asking bKash itself (its callback and the app's
        // confirm): a shared secret here must never stand in for that.
        if ((string) data_get($intent->meta, 'gateway') === 'bkash_pgw') {
            return response()->json(['message' => 'This top-up is confirmed with bKash, not by webhook.'], 409);
        }
        // What is credited is what the top-up was opened for, never a figure the webhook brings.
        if (isset($validated['amount']) && abs((float) $validated['amount'] - (float) $intent->amount) >= 0.005) {
            Log::warning('Add-money webhook named another amount than its top-up.', ['intent_id' => $intent->intent_id, 'amount' => $validated['amount']]);

            throw ValidationException::withMessages(['amount' => ['The amount does not match this top-up.']]);
        }

        $nextStatus = $this->normalizeIntentStatus((string) $validated['status']);
        $currentStatus = $this->normalizeIntentStatus((string) $intent->status);

        if (! $this->canTransitionIntentStatus($currentStatus, $nextStatus)) {
            if ($currentStatus === $nextStatus) {
                return response()->json([
                    'message' => 'Webhook accepted. Intent already in requested status.',
                    'intent_id' => $intent->intent_id,
                    'status' => $currentStatus,
                ]);
            }

            throw ValidationException::withMessages([
                'status' => ["Invalid add-money intent transition: {$currentStatus} -> {$nextStatus}."],
            ]);
        }

        $meta = is_array($intent->meta) ? $intent->meta : [];
        $meta = $this->appendWebhookHistory(
            $meta,
            [
                'status' => $nextStatus,
                'provider_reference' => $validated['provider_reference'] ?? null,
                'amount' => $validated['amount'] ?? null,
                'currency' => $validated['currency'] ?? null,
                'payload' => $validated['payload'] ?? null,
                'at' => now()->toIso8601String(),
            ],
        );

        if ($nextStatus !== 'CONFIRMED') {
            $intent->update([
                'status' => $nextStatus,
                'provider_reference' => $validated['provider_reference'] ?? $intent->provider_reference,
                'meta' => $meta,
            ]);

            return response()->json([
                'message' => 'Add-money intent status updated from webhook.',
                'intent_id' => $intent->intent_id,
                'status' => $nextStatus,
            ]);
        }

        if ($intent->confirmed_at) {
            $intent->update([
                'status' => 'CONFIRMED',
                'provider_reference' => $validated['provider_reference'] ?? $intent->provider_reference,
                'meta' => $meta,
            ]);

            return response()->json([
                'message' => 'Add-money intent already confirmed.',
                'intent_id' => $intent->intent_id,
                'status' => 'CONFIRMED',
            ]);
        }

        $user = $intent->user;
        if (! $user instanceof User) {
            throw ValidationException::withMessages([
                'intent_id' => ['Intent user is invalid.'],
            ]);
        }

        $wallet = $this->walletFlow->walletFor($user, $intent->currency);
        $amount = round((float) $intent->amount, 2);

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'add_money',
            'credit',
            $amount,
            0,
            $amount,
            'Top up via webhook ('.$intent->method_code.')',
            [
                'intent_id' => $intent->intent_id,
                'provider_reference' => $validated['provider_reference'] ?? null,
                'method_code' => $intent->method_code,
                'counterparty' => [
                    'type' => 'SYSTEM',
                    'name' => $intent->method_code,
                ],
            ],
            idempotencyKey: 'add-money:'.$intent->intent_id,
        );

        $meta['transaction_ref'] = $tx->tx_ref;
        $meta['confirmed_via'] = 'webhook';

        $intent->update([
            'status' => 'CONFIRMED',
            'provider_reference' => $validated['provider_reference'] ?? $intent->provider_reference,
            'confirmed_at' => now(),
            'meta' => $meta,
        ]);

        return response()->json([
            'message' => 'Add-money intent confirmed from webhook.',
            'intent_id' => $intent->intent_id,
            'status' => 'CONFIRMED',
            'transaction_ref' => $tx->tx_ref,
        ]);
    }

    public function bkashAddMoneyCallback(Request $request): Response
    {
        $intentId = trim((string) $request->query('intent_id', ''));
        $paymentId = trim((string) ($request->query('paymentID') ?? $request->query('payment_id', '')));
        $status = strtolower(trim((string) $request->query('status', '')));

        $intent = AddMoneyIntent::query()
            ->where('intent_id', $intentId)
            ->first();

        if (! $intent instanceof AddMoneyIntent) {
            return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                'intent_id' => $intentId,
                'status' => 'failed',
                'payment_id' => $paymentId !== '' ? $paymentId : null,
            ]));
        }

        $meta = is_array($intent->meta) ? $intent->meta : [];
        $paymentId = $paymentId !== '' ? $paymentId : trim((string) data_get($meta, 'bkash.payment_id', ''));

        if (strtoupper((string) $intent->status) === 'CONFIRMED') {
            return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                'intent_id' => $intent->intent_id,
                'status' => 'completed',
                'payment_id' => $paymentId !== '' ? $paymentId : null,
            ]));
        }

        if (in_array($status, ['failure', 'failed'], true)) {
            $intent->update([
                'status' => 'FAILED',
                'provider_reference' => $paymentId !== '' ? $paymentId : $intent->provider_reference,
                'meta' => $this->mergeBkashMeta($meta, [
                    'paymentID' => $paymentId,
                    'transactionStatus' => 'Failed',
                    'statusMessage' => 'Payment failed in bKash checkout.',
                ]),
            ]);

            return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                'intent_id' => $intent->intent_id,
                'status' => 'failed',
                'payment_id' => $paymentId !== '' ? $paymentId : null,
            ]));
        }

        if (in_array($status, ['cancel', 'cancelled', 'canceled'], true)) {
            $intent->update([
                'status' => 'CANCELLED',
                'provider_reference' => $paymentId !== '' ? $paymentId : $intent->provider_reference,
                'meta' => $this->mergeBkashMeta($meta, [
                    'paymentID' => $paymentId,
                    'transactionStatus' => 'Cancelled',
                    'statusMessage' => 'Payment cancelled in bKash checkout.',
                ]),
            ]);

            return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                'intent_id' => $intent->intent_id,
                'status' => 'cancelled',
                'payment_id' => $paymentId !== '' ? $paymentId : null,
            ]));
        }

        // The payment bKash sends back must be the one opened for this top-up.
        $openedPaymentId = trim((string) data_get($meta, 'bkash.payment_id', ''));
        if ($paymentId === '' || $openedPaymentId === '' || ! hash_equals($openedPaymentId, $paymentId)) {
            return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                'intent_id' => $intent->intent_id,
                'status' => 'failed',
            ]));
        }

        try {
            $providerPayload = $this->bkashPayments->executePayment($paymentId);
        } catch (\Throwable $exception) {
            try {
                $providerPayload = $this->bkashPayments->queryPayment($paymentId);
            } catch (\Throwable $fallbackException) {
                $intent->update([
                    'status' => 'FAILED',
                    'provider_reference' => $paymentId,
                    'meta' => $this->mergeBkashMeta($meta, [
                        'paymentID' => $paymentId,
                        'transactionStatus' => 'Failed',
                        'statusMessage' => $fallbackException->getMessage(),
                    ]),
                ]);

                return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                    'intent_id' => $intent->intent_id,
                    'status' => 'failed',
                    'payment_id' => $paymentId,
                ]));
            }
        }

        $meta = is_array($intent->meta) ? $intent->meta : [];
        $meta = $this->mergeBkashMeta($meta, $providerPayload);

        if ($this->bkashPayments->isSuccessfulStatus($providerPayload)) {
            try {
                $result = $this->finalizeBkashPaymentIntent($intent, $providerPayload, $meta, 'bkash_callback');
            } catch (ValidationException) {
                return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                    'intent_id' => $intent->intent_id,
                    'status' => 'failed',
                    'payment_id' => $paymentId,
                ]));
            }

            return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                'intent_id' => $result['intent']->intent_id,
                'status' => 'completed',
                'payment_id' => $paymentId,
            ]));
        }

        if ($this->bkashPayments->isCancelledStatus($providerPayload)) {
            $intent->update([
                'status' => 'CANCELLED',
                'provider_reference' => $paymentId,
                'meta' => $meta,
            ]);

            return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                'intent_id' => $intent->intent_id,
                'status' => 'cancelled',
                'payment_id' => $paymentId,
            ]));
        }

        if (! $this->bkashPayments->isPendingStatus($providerPayload)) {
            $intent->update([
                'status' => 'FAILED',
                'provider_reference' => $paymentId,
                'meta' => $meta,
            ]);

            return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
                'intent_id' => $intent->intent_id,
                'status' => 'failed',
                'payment_id' => $paymentId,
            ]));
        }

        $intent->update([
            'status' => 'PROCESSING',
            'provider_reference' => $paymentId,
            'meta' => $meta,
        ]);

        return redirect()->to($this->publicRoute('wallet.add-money.bkash.return', [
            'intent_id' => $intent->intent_id,
            'status' => 'processing',
            'payment_id' => $paymentId,
        ]));
    }

    public function bkashAddMoneyReturn(Request $request): Response
    {
        $status = strtoupper(trim((string) $request->query('status', 'PENDING')));
        $intentId = trim((string) $request->query('intent_id', ''));
        $paymentId = trim((string) $request->query('payment_id', ''));

        return $this->renderPaymentReturnPage(
            status: $status,
            intentId: $intentId,
            paymentId: $paymentId,
            channel: 'bkash',
        );
    }

    private function assertAddMoneyWebhookSecret(Request $request): void
    {
        $configured = trim((string) config('services.add_money.webhook_secret', ''));
        // No secret means nobody can prove they are the provider, so nobody gets in.
        if ($configured === '') {
            abort(503, 'Add money webhook secret is not configured.');
        }

        $incoming = trim((string) $request->header('X-Webhook-Secret'));
        if ($incoming === '' || ! hash_equals($configured, $incoming)) {
            abort(401, 'Invalid webhook secret.');
        }
    }

    private function canTransitionIntentStatus(string $from, string $to): bool
    {
        $map = [
            'PENDING' => ['PENDING', 'PROCESSING', 'CONFIRMED', 'FAILED', 'CANCELLED', 'EXPIRED'],
            'PROCESSING' => ['PROCESSING', 'CONFIRMED', 'FAILED', 'CANCELLED'],
            'CONFIRMED' => ['CONFIRMED'],
            'FAILED' => ['FAILED'],
            'CANCELLED' => ['CANCELLED'],
            'EXPIRED' => ['EXPIRED'],
        ];

        $allowed = $map[$from] ?? [$from];

        return in_array($to, $allowed, true);
    }

    /**
     * @param  array<string, mixed>  $meta
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function appendWebhookHistory(array $meta, array $payload): array
    {
        $history = [];
        if (isset($meta['webhook_history']) && is_array($meta['webhook_history'])) {
            $history = $meta['webhook_history'];
        }

        $history[] = $payload;
        $meta['webhook_history'] = array_slice($history, -20);

        return $meta;
    }

    private function renderPaymentReturnPage(
        string $status,
        string $intentId,
        string $paymentId = '',
        string $channel = 'payment',
    ): Response {
        $normalizedStatus = strtolower(trim($status));

        $ui = match ($normalizedStatus) {
            'completed', 'success', 'succeeded' => [
                'badge' => 'PAYMENT COMPLETE',
                'title' => 'Payment confirmed',
                'message' => 'Your add money request has been received. NyZen is updating your wallet now.',
                'accent' => '#20D07A',
                'glow' => 'rgba(32,208,122,0.22)',
                'icon' => 'OK',
            ],
            'processing', 'pending' => [
                'badge' => 'PAYMENT PROCESSING',
                'title' => 'Payment is processing',
                'message' => 'The payment is still being verified. You can return to NyZen and check again shortly.',
                'accent' => '#F9B233',
                'glow' => 'rgba(249,178,51,0.20)',
                'icon' => '...',
            ],
            'cancelled', 'canceled' => [
                'badge' => 'PAYMENT CANCELLED',
                'title' => 'Payment was cancelled',
                'message' => 'The checkout was cancelled before completion. You can return to NyZen and start again.',
                'accent' => '#FF8A3D',
                'glow' => 'rgba(255,138,61,0.22)',
                'icon' => '--',
            ],
            default => [
                'badge' => 'PAYMENT FAILED',
                'title' => 'Payment could not be completed',
                'message' => 'The payment was not confirmed. Return to NyZen and try the add money flow again.',
                'accent' => '#FF5D73',
                'glow' => 'rgba(255,93,115,0.22)',
                'icon' => 'X',
            ],
        };

        $payload = json_encode([
            'source' => 'nyzen-payment-return',
            'status' => strtoupper($normalizedStatus !== '' ? $normalizedStatus : 'pending'),
            'intent_id' => $intentId,
            'payment_id' => $paymentId,
            'channel' => $channel,
        ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);

        $safeTitle = e((string) $ui['title']);
        $safeMessage = e((string) $ui['message']);
        $safeBadge = e((string) $ui['badge']);
        $safeStatus = e(strtoupper($normalizedStatus !== '' ? $normalizedStatus : 'PENDING'));
        $safeIntentId = e($intentId !== '' ? $intentId : 'Unavailable');
        $safePaymentId = e($paymentId !== '' ? $paymentId : 'Unavailable');
        $safeAccent = e((string) $ui['accent']);
        $safeGlow = e((string) $ui['glow']);
        $safeIcon = e((string) $ui['icon']);
        $safePayload = e($payload ?: '{}');

        $html = <<<HTML
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark">
    <title>NyZen Payment Return</title>
    <style>
        :root{color-scheme:dark}
        *{box-sizing:border-box}
        body{margin:0;min-height:100vh;font-family:Arial,sans-serif;background:radial-gradient(circle at top,#182b4d 0,#0b1424 42%,#060b14 100%);color:#f5f7fb;display:flex;align-items:center;justify-content:center;padding:24px}
        .shell{width:min(100%,460px)}
        .card{position:relative;overflow:hidden;background:rgba(10,17,30,.92);border:1px solid rgba(255,255,255,.08);border-radius:28px;padding:28px;box-shadow:0 24px 80px rgba(0,0,0,.42)}
        .card:before{content:"";position:absolute;inset:auto -60px -80px auto;width:180px;height:180px;border-radius:999px;background:{$safeGlow};filter:blur(8px)}
        .badge{display:inline-flex;align-items:center;gap:8px;padding:9px 14px;border-radius:999px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.08);font-size:11px;font-weight:700;letter-spacing:.12em;color:{$safeAccent}}
        .hero{display:flex;align-items:center;gap:16px;margin:18px 0 14px}
        .icon{width:54px;height:54px;border-radius:18px;background:{$safeGlow};border:1px solid rgba(255,255,255,.08);display:flex;align-items:center;justify-content:center;font-size:18px;color:{$safeAccent};font-weight:700}
        h1{margin:0;font-size:28px;line-height:1.12}
        .lead{margin:0;color:#b9c6db;line-height:1.6;font-size:15px}
        .meta{display:grid;grid-template-columns:1fr;gap:12px;margin-top:22px}
        .meta-row{background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.08);border-radius:18px;padding:14px 16px;text-align:left}
        .meta-label{display:block;font-size:11px;letter-spacing:.1em;text-transform:uppercase;color:#7f91ad;margin-bottom:6px}
        .meta-value{display:block;font-size:14px;color:#f5f7fb;word-break:break-word}
        .status{color:{$safeAccent};font-weight:700}
        .actions{display:flex;flex-direction:column;gap:12px;margin-top:22px}
        .button{appearance:none;border:0;border-radius:16px;background:linear-gradient(135deg,{$safeAccent},#7c4dff);color:#fff;padding:14px 18px;font-size:15px;font-weight:700;cursor:pointer}
        .ghost{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.08)}
        .foot{margin-top:18px;font-size:13px;color:#93a3bb;line-height:1.5;text-align:center}
        .counter{color:#f5f7fb;font-weight:700}
    </style>
</head>
<body>
    <div class="shell">
        <div class="card">
            <div class="badge">{$safeBadge}</div>
            <div class="hero">
                <div class="icon" aria-hidden="true">{$safeIcon}</div>
                <div>
                    <h1>{$safeTitle}</h1>
                </div>
            </div>
            <p class="lead">{$safeMessage}</p>
            <div class="meta">
                <div class="meta-row">
                    <span class="meta-label">Status</span>
                    <span class="meta-value status">{$safeStatus}</span>
                </div>
                <div class="meta-row">
                    <span class="meta-label">Intent ID</span>
                    <span class="meta-value">{$safeIntentId}</span>
                </div>
                <div class="meta-row">
                    <span class="meta-label">Payment ID</span>
                    <span class="meta-value">{$safePaymentId}</span>
                </div>
            </div>
            <div class="actions">
                <button class="button" type="button" onclick="returnToApp()">Return to NyZen</button>
                <button class="button ghost" type="button" onclick="goBackFallback()">Go Back</button>
            </div>
            <p class="foot">This page will try to hand control back to NyZen in <span id="counter" class="counter">3</span>s. If nothing happens, use the button above.</p>
        </div>
    </div>
    <script>
        const payload = {$safePayload};
        function notifyApp() {
            try {
                if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
                    window.ReactNativeWebView.postMessage(JSON.stringify(payload));
                }
            } catch (error) {}
        }
        function goBackFallback() {
            notifyApp();
            try { history.back(); } catch (error) {}
        }
        function returnToApp() {
            notifyApp();
            try { window.close(); } catch (error) {}
            setTimeout(() => {
                goBackFallback();
            }, 150);
        }
        notifyApp();
        setTimeout(notifyApp, 300);
        let seconds = 3;
        const counter = document.getElementById('counter');
        const timer = setInterval(() => {
            seconds -= 1;
            if (counter) counter.textContent = String(Math.max(seconds, 0));
            if (seconds <= 0) {
                clearInterval(timer);
                returnToApp();
            }
        }, 1000);
    </script>
</body>
</html>
HTML;

        return response($html, 200)->header('Content-Type', 'text/html; charset=UTF-8');
    }
}
