<?php

namespace App\Http\Controllers\Api\Concerns;

use App\Models\AddMoneyIntent;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * What adding money and the gateways calling back both need: finishing a bKash payment and reading an intent.
 */
trait ManagesAddMoneyIntents
{
    /**
     * @param  array<string, mixed>  $providerPayload
     * @param  array<string, mixed>  $meta
     * @return array{intent:AddMoneyIntent, transaction:Transaction}
     */
    private function finalizeBkashPaymentIntent(
        AddMoneyIntent $intent,
        array $providerPayload,
        array $meta,
        string $confirmedVia,
    ): array {
        $existingTransaction = $this->resolveAddMoneyIntentTransaction($intent);
        if ($intent->confirmed_at && $existingTransaction instanceof Transaction) {
            return [
                'intent' => $intent->fresh(),
                'transaction' => $existingTransaction,
            ];
        }

        $user = $intent->user;
        if (! $user instanceof User) {
            throw ValidationException::withMessages([
                'intent_id' => ['Intent user is invalid.'],
            ]);
        }

        $this->assertBkashPaymentIsForIntent($intent, $providerPayload);

        $wallet = $this->walletFlow->walletFor($user, $intent->currency);
        $paymentId = $this->bkashPayments->extractPaymentId($providerPayload);
        $trxId = $this->bkashPayments->extractTransactionId($providerPayload);
        $providerReference = $trxId ?: $paymentId;

        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'add_money',
            'credit',
            (float) $intent->amount,
            0,
            (float) $intent->amount,
            $intent->note ?? 'Top up via bKash',
            [
                'intent_id' => $intent->intent_id,
                'provider_reference' => $providerReference !== '' ? $providerReference : null,
                'method_code' => $intent->method_code,
                'counterparty' => [
                    'type' => 'SYSTEM',
                    'name' => 'bKash',
                ],
                'gateway' => 'bkash_pgw',
                'payment_id' => $paymentId !== '' ? $paymentId : null,
                'trx_id' => $trxId,
            ],
            idempotencyKey: 'add-money:'.$intent->intent_id,
        );

        $meta = $this->mergeBkashMeta($meta, $providerPayload);
        $meta['transaction_ref'] = $tx->tx_ref;
        $meta['confirmed_via'] = $confirmedVia;

        $intent->update([
            'status' => 'CONFIRMED',
            'provider_reference' => $providerReference !== '' ? $providerReference : $intent->provider_reference,
            'confirmed_at' => now(),
            'meta' => $meta,
        ]);

        return [
            'intent' => $intent->fresh(),
            'transaction' => $tx,
        ];
    }

    /**
     * @param  array<string, mixed>  $meta
     * @param  array<string, mixed>  $providerPayload
     * @return array<string, mixed>
     */
    /**
     * A completed bKash payment is only good for the top-up it was opened for: the same payment
     * id, invoice and amount that were saved when checkout began. Without this, a small payment
     * of one's own could be presented against a much larger top-up.
     *
     * @param  array<string, mixed>  $providerPayload
     */
    private function assertBkashPaymentIsForIntent(AddMoneyIntent $intent, array $providerPayload): void
    {
        $opened = is_array(data_get($intent->getOriginal('meta'), 'bkash'))
            ? (array) data_get($intent->getOriginal('meta'), 'bkash')
            : [];
        $expectedId = trim((string) ($opened['payment_id'] ?? ''));
        $paidId = $this->bkashPayments->extractPaymentId($providerPayload);

        $invoice = trim((string) ($providerPayload['merchantInvoiceNumber'] ?? ''));
        $expectedInvoice = trim((string) ($opened['merchant_invoice'] ?? ''));

        $paid = $providerPayload['amount'] ?? null;
        $expectedAmount = $opened['payable_amount'] ?? null;
        $currency = strtoupper(trim((string) ($providerPayload['currency'] ?? 'BDT')));

        $matches = $expectedId !== '' && hash_equals($expectedId, $paidId)
            && ($invoice === '' || $expectedInvoice === '' || hash_equals($expectedInvoice, $invoice))
            && is_numeric($paid) && is_numeric($expectedAmount) && abs((float) $paid - (float) $expectedAmount) < 0.005
            && $currency === 'BDT';

        if (! $matches) {
            throw ValidationException::withMessages([
                'provider_reference' => ['This payment does not belong to this top-up.'],
            ]);
        }
    }

    private function mergeBkashMeta(array $meta, array $providerPayload): array
    {
        $meta['gateway'] = 'bkash_pgw';
        $current = is_array($meta['bkash'] ?? null) ? $meta['bkash'] : [];
        $message = $this->bkashPayments->providerMessage($providerPayload, '');
        $status = $this->bkashPayments->extractTransactionStatus($providerPayload);
        $paymentId = $this->bkashPayments->extractPaymentId($providerPayload);
        $trxId = $this->bkashPayments->extractTransactionId($providerPayload);

        $meta['bkash'] = array_filter(array_merge($current, [
            'payment_id' => $paymentId !== '' ? $paymentId : ($current['payment_id'] ?? null),
            'trx_id' => $trxId ?? ($current['trx_id'] ?? null),
            'transaction_status' => $status !== '' ? $status : ($current['transaction_status'] ?? null),
            'status_code' => trim((string) ($providerPayload['statusCode'] ?? $current['status_code'] ?? '')) ?: null,
            'status_message' => $message !== '' ? $message : ($current['status_message'] ?? null),
            'merchant_invoice' => trim((string) (
                $providerPayload['merchantInvoiceNumber']
                ?? $current['merchant_invoice']
                ?? ''
            )) ?: null,
            'payer_reference' => trim((string) (
                $providerPayload['payerReference']
                ?? $current['payer_reference']
                ?? ''
            )) ?: null,
            'amount' => trim((string) ($providerPayload['amount'] ?? $current['amount'] ?? '')) ?: null,
            'currency' => trim((string) ($providerPayload['currency'] ?? $current['currency'] ?? '')) ?: null,
            'payment_create_time' => trim((string) (
                $providerPayload['paymentCreateTime']
                ?? $current['payment_create_time']
                ?? ''
            )) ?: null,
            'payment_execute_time' => trim((string) (
                $providerPayload['paymentExecuteTime']
                ?? $current['payment_execute_time']
                ?? ''
            )) ?: null,
            'last_verified_at' => now()->toIso8601String(),
        ]), static fn ($value): bool => $value !== null && $value !== '');

        return $meta;
    }

    private function resolveAddMoneyIntentTransaction(AddMoneyIntent $intent): ?Transaction
    {
        $meta = is_array($intent->meta) ? $intent->meta : [];
        $reference = trim((string) ($meta['transaction_ref'] ?? ''));
        if ($reference === '') {
            return null;
        }

        return Transaction::query()
            ->where('tx_ref', $reference)
            ->first();
    }

    private function normalizeIntentStatus(string $status): string
    {
        $normalized = strtoupper(trim($status));
        if ($normalized === 'SUCCESS') {
            return 'CONFIRMED';
        }
        if ($normalized === 'CANCELED') {
            return 'CANCELLED';
        }

        return $normalized;
    }

    /**
     * Force payment providers to use the configured public APP_URL instead of the current request host.
     */
    private function publicRoute(string $name, array $parameters = []): string
    {
        $baseUrl = rtrim((string) config('app.url', ''), '/');
        $path = route($name, $parameters, false);
        $path = '/'.ltrim($path, '/');

        return $baseUrl !== '' ? $baseUrl.$path : route($name, $parameters);
    }
}
