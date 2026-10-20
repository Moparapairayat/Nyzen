<?php

namespace App\Http\Controllers\Api\AddMoney;

use App\Http\Controllers\Api\Concerns\ManagesAddMoneyIntents;
use App\Http\Controllers\Api\Concerns\PresentsTransactions;
use App\Http\Controllers\Controller;
use App\Models\AddMoneyIntent;
use App\Models\Transaction;
use App\Models\User;
use App\Services\BkashPaymentService;
use App\Services\UsdtDepositService;
use App\Services\WalletFlowService;
use App\Support\DevMoney;
use App\Support\UsdtNetworks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Adding money: the methods on offer, starting and confirming an intent, and its history.
 */
class AddMoneyController extends Controller
{
    use ManagesAddMoneyIntents;
    use PresentsTransactions;

    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly BkashPaymentService $bkashPayments,
    ) {}

    public function addMoneyMethods(Request $request): JsonResponse
    {
        $requestedCurrency = $request->query('currency');
        $walletSummary = $this->walletFlow->summarizeWallets(
            $request->user(),
            is_string($requestedCurrency) ? $requestedCurrency : null,
        );
        $activeCurrency = (string) ($walletSummary['active_currency'] ?? 'USD');
        $wallet = is_array($walletSummary['wallet'] ?? null) ? $walletSummary['wallet'] : [];
        $methods = array_values(array_filter(
            $this->addMoneyMethodCatalog(),
            fn (array $method): bool => strtoupper((string) ($method['currency'] ?? '')) === $activeCurrency,
        ));

        return response()->json([
            'methods' => array_values($methods),
            'wallet' => [
                'available_balance' => (float) ($wallet['available_balance'] ?? 0),
                'current_balance' => (float) ($wallet['current_balance'] ?? 0),
                'ledger_balance' => (float) ($wallet['ledger_balance'] ?? 0),
                'currency' => (string) ($wallet['currency'] ?? $activeCurrency),
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $activeCurrency,
            'image_path' => '',
        ]);
    }

    public function addMoneyIntent(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'method_code' => ['required', 'string', 'max:80'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'currency' => ['nullable', 'string', 'between:3,4'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $methodCode = strtoupper(trim((string) $validated['method_code']));
        $currency = strtoupper((string) ($validated['currency'] ?? ''));
        $method = $this->findAddMoneyMethod($methodCode, $currency !== '' ? $currency : null);
        if ($method === null) {
            throw ValidationException::withMessages([
                'method_code' => ['Selected add-money method is not available.'],
            ]);
        }
        // USDT is sent to the customer's own address; there is no amount to book in advance.
        if (($method['gateway'] ?? '') === 'usdt_address') {
            throw ValidationException::withMessages([
                'method_code' => ['Send USDT to your deposit address instead.'],
            ]);
        }

        $currency = strtoupper((string) ($validated['currency'] ?? $method['currency'] ?? 'USD'));
        if ($currency !== strtoupper((string) ($method['currency'] ?? 'USD'))) {
            throw ValidationException::withMessages([
                'currency' => ['Selected currency is not supported for this funding method.'],
            ]);
        }

        $inputAmount = round((float) $validated['amount'], 2);
        $minAmount = round((float) ($method['min_amount'] ?? 0.01), 2);
        $maxAmount = round((float) ($method['max_amount'] ?? $inputAmount), 2);
        $validationCurrency = $currency;
        if ($this->shouldUseBkashGateway($method)) {
            $validationCurrency = strtoupper((string) ($method['entry_currency'] ?? 'BDT'));
        }

        if ($inputAmount < $minAmount || $inputAmount > $maxAmount) {
            throw ValidationException::withMessages([
                'amount' => ["Amount must be between {$minAmount} and {$maxAmount} {$validationCurrency}."],
            ]);
        }

        $amount = $inputAmount;
        $meta = [
            'method' => $method,
        ];

        if ($this->shouldUseBkashGateway($method)) {
            $entryCurrency = strtoupper((string) ($method['entry_currency'] ?? 'BDT'));
            $walletCreditCurrency = $currency;
            $walletCreditAmount = round(
                $this->walletFlow->convertAmount($inputAmount, $entryCurrency, $walletCreditCurrency),
                2,
            );

            if ($walletCreditAmount <= 0) {
                throw ValidationException::withMessages([
                    'amount' => ['Unable to calculate wallet credit for this bKash payment.'],
                ]);
            }

            $amount = $walletCreditAmount;
            $meta['bkash'] = [
                'input_amount' => number_format($inputAmount, 2, '.', ''),
                'input_currency' => $entryCurrency,
                'wallet_credit_amount' => $walletCreditAmount,
                'wallet_credit_currency' => $walletCreditCurrency,
                'payable_amount' => number_format($inputAmount, 2, '.', ''),
                'payable_currency' => 'BDT',
                'estimated_rate' => $this->walletFlow->convertAmount(1, $entryCurrency, $walletCreditCurrency),
            ];
        }

        $intent = AddMoneyIntent::create([
            'intent_id' => 'intent-'.Str::lower(Str::random(18)),
            'user_id' => $request->user()->id,
            'method_code' => $methodCode,
            'amount' => $amount,
            'currency' => $currency,
            'status' => 'PENDING',
            'note' => $validated['note'] ?? null,
            'meta' => $meta,
            'expires_at' => now()->addMinutes(15),
        ]);

        $checkout = [
            'required' => false,
            'type' => 'mock-confirm',
        ];

        if ($this->shouldUseBkashGateway($method)) {
            try {
                $callbackUrl = $this->publicRoute('wallet.add-money.bkash.callback', [
                    'intent_id' => $intent->intent_id,
                ]);
                $returnUrl = $this->publicRoute('wallet.add-money.bkash.return', [
                    'intent_id' => $intent->intent_id,
                ]);
                $walletCreditAmount = round((float) $intent->amount, 2);
                $walletCreditCurrency = strtoupper((string) $intent->currency);
                $payableCurrency = 'BDT';
                $existingBkashMeta = is_array($intent->meta) ? (array) ($intent->meta['bkash'] ?? []) : [];
                $payableAmount = round((float) ($existingBkashMeta['payable_amount'] ?? 0), 2);
                if ($payableAmount <= 0) {
                    $payableAmount = round(
                        $this->walletFlow->convertAmount($walletCreditAmount, $walletCreditCurrency, $payableCurrency),
                        2,
                    );
                }

                if ($payableAmount <= 0) {
                    throw new \RuntimeException('Unable to prepare the bKash payment amount.');
                }

                $checkoutSession = $this->bkashPayments->createAddMoneyCheckout(
                    $request->user(),
                    $intent,
                    $callbackUrl,
                    $payableAmount,
                    $payableCurrency,
                );

                $meta = is_array($intent->meta) ? $intent->meta : [];
                $meta['gateway'] = 'bkash_pgw';
                $meta['bkash'] = [
                    ...$existingBkashMeta,
                    'payment_id' => $checkoutSession['payment_id'],
                    'checkout_url' => $checkoutSession['checkout_url'],
                    'callback_url' => $callbackUrl,
                    'return_url' => $returnUrl,
                    'payment_status' => $checkoutSession['payment_status'],
                    'merchant_invoice' => $checkoutSession['merchant_invoice'],
                    'wallet_credit_amount' => $walletCreditAmount,
                    'wallet_credit_currency' => $walletCreditCurrency,
                    'payable_amount' => number_format($payableAmount, 2, '.', ''),
                    'payable_currency' => $payableCurrency,
                ];

                $intent->update([
                    'meta' => $meta,
                    'provider_reference' => $checkoutSession['payment_id'],
                ]);

                $checkout = [
                    'required' => true,
                    'type' => 'hosted_checkout',
                    'provider' => 'bkash',
                    'url' => $checkoutSession['checkout_url'],
                    'session_id' => $checkoutSession['payment_id'],
                    'callback_url' => $returnUrl,
                ];
            } catch (\Throwable $exception) {
                $meta = is_array($intent->meta) ? $intent->meta : [];
                $meta['gateway'] = 'bkash_pgw';
                $meta['checkout_error'] = $exception->getMessage();
                $intent->update([
                    'status' => 'FAILED',
                    'meta' => $meta,
                ]);

                throw ValidationException::withMessages([
                    'method_code' => [$exception->getMessage()],
                ]);
            }
        }

        return response()->json([
            'intent' => [
                'intent_id' => $intent->intent_id,
                'status' => $intent->status,
                'amount' => (float) $intent->amount,
                'method_code' => $intent->method_code,
                'currency' => $intent->currency,
                'created_at' => optional($intent->created_at)?->toIso8601String(),
            ],
            'checkout' => $checkout,
            'summary' => [
                'min_amount' => (float) $minAmount,
                'max_amount' => (float) $maxAmount,
                'fee_percent' => (float) ($method['fee_percent'] ?? 0),
                'fee_fixed' => (float) ($method['fee_fixed'] ?? 0),
            ],
        ]);
    }

    public function addMoneyIntentStatus(Request $request, string $intentId): JsonResponse
    {
        $intent = AddMoneyIntent::query()
            ->where('intent_id', $intentId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        return response()->json($this->formatAddMoneyIntentStatusResponse($intent));
    }

    public function addMoneyConfirm(Request $request, string $intentId): JsonResponse
    {
        $validated = $request->validate([
            'provider_reference' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $intent = AddMoneyIntent::query()
            ->where('intent_id', $intentId)
            ->where('user_id', $request->user()->id)
            ->firstOrFail();

        $currentStatus = $this->normalizeIntentStatus((string) $intent->status);
        if ($currentStatus === 'CONFIRMED') {
            $wallet = $this->walletFlow->walletFor($request->user(), $intent->currency);
            $transaction = $this->resolveAddMoneyIntentTransaction($intent);
            $displayBalance = (float) $this->walletFlow->displayBalance($wallet, $intent->currency);

            return response()->json([
                'intent' => [
                    'intent_id' => $intent->intent_id,
                    'status' => 'CONFIRMED',
                ],
                'transaction' => $transaction instanceof Transaction
                    ? $this->serializeTransaction($transaction)
                    : null,
                'new_balance' => $displayBalance,
                'wallet' => [
                    'new_balance' => $displayBalance,
                ],
            ]);
        }

        if (in_array($currentStatus, ['FAILED', 'CANCELLED'], true)) {
            throw ValidationException::withMessages([
                'intent_id' => ['This intent is not payable in its current status.'],
            ]);
        }

        if ($intent->expires_at && $intent->expires_at->isPast()) {
            $intent->update([
                'status' => 'EXPIRED',
            ]);

            throw ValidationException::withMessages([
                'intent_id' => ['Intent expired. Please create a new one.'],
            ]);
        }

        $meta = is_array($intent->meta) ? $intent->meta : [];
        if ((string) ($meta['gateway'] ?? '') === 'bkash_pgw') {
            return $this->confirmBkashPaymentIntent($request, $intent, $validated, $meta);
        }

        // Every real gateway confirmed above; anything else is a test intent with no payment behind it.
        abort_unless(DevMoney::allowed(), 422, 'This top-up has no payment to confirm.');

        $user = $request->user();
        $wallet = $this->walletFlow->walletFor($user, $intent->currency);
        $amount = (float) $intent->amount;
        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'add_money',
            'credit',
            $amount,
            0,
            $amount,
            $validated['note'] ?? ('Top up via '.$intent->method_code),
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
        $meta['confirmed_via'] = 'user_confirm';

        $intent->update([
            'status' => 'CONFIRMED',
            'provider_reference' => $validated['provider_reference'] ?? null,
            'confirmed_at' => now(),
            'meta' => $meta,
        ]);

        return response()->json([
            'intent' => [
                'intent_id' => $intent->intent_id,
                'status' => 'CONFIRMED',
            ],
            'transaction' => $this->serializeTransaction($tx),
            'new_balance' => (float) $wallet->fresh()->balance,
            'wallet' => [
                'new_balance' => (float) $wallet->fresh()->balance,
            ],
        ]);
    }

    public function addMoneyHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'between:3,4'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = AddMoneyIntent::query()
            ->where('user_id', $request->user()->id)
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['currency'])) {
            $query->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }

        $rows = $query->paginate($limit);

        return response()->json([
            'histories' => collect($rows->items())->map(fn (AddMoneyIntent $row): array => [
                'intent_id' => $row->intent_id,
                'reference' => is_array($row->meta) ? ($row->meta['transaction_ref'] ?? null) : null,
                'method_code' => $row->method_code,
                'amount' => (float) $row->amount,
                'currency' => $row->currency,
                'status' => $row->status,
                'note' => $row->note,
                'created_at' => optional($row->created_at)?->toIso8601String(),
                'confirmed_at' => optional($row->confirmed_at)?->toIso8601String(),
            ])->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    /**
     * @param  array<string, mixed>  $validated
     * @param  array<string, mixed>  $meta
     */
    private function confirmBkashPaymentIntent(
        Request $request,
        AddMoneyIntent $intent,
        array $validated,
        array $meta,
    ): JsonResponse {
        $paymentId = trim((string) (data_get($meta, 'bkash.payment_id') ?? ''));

        if ($paymentId === '') {
            throw ValidationException::withMessages([
                'provider_reference' => ['bKash payment reference is required.'],
            ]);
        }

        try {
            $providerPayload = $this->bkashPayments->queryPayment($paymentId);
        } catch (\Throwable $exception) {
            throw ValidationException::withMessages([
                'provider_reference' => [$exception->getMessage()],
            ]);
        }

        $meta = $this->mergeBkashMeta($meta, $providerPayload);

        if ($this->bkashPayments->isCancelledStatus($providerPayload)) {
            $intent->update([
                'status' => 'CANCELLED',
                'provider_reference' => $paymentId,
                'meta' => $meta,
            ]);

            throw ValidationException::withMessages([
                'provider_reference' => ['The payment was cancelled before completion.'],
            ]);
        }

        if (! $this->bkashPayments->isSuccessfulStatus($providerPayload)) {
            if ($this->bkashPayments->isPendingStatus($providerPayload)) {
                $intent->update([
                    'status' => 'PROCESSING',
                    'provider_reference' => $paymentId,
                    'meta' => $meta,
                ]);

                $wallet = $this->walletFlow->walletFor($request->user(), $intent->currency);
                $displayBalance = (float) $this->walletFlow->displayBalance($wallet, $intent->currency);

                return response()->json([
                    'intent' => [
                        'intent_id' => $intent->intent_id,
                        'status' => 'PROCESSING',
                    ],
                    'payment_status' => $this->bkashPayments->extractTransactionStatus($providerPayload),
                    'new_balance' => $displayBalance,
                    'wallet' => [
                        'new_balance' => $displayBalance,
                    ],
                ]);
            }

            $intent->update([
                'status' => 'FAILED',
                'provider_reference' => $paymentId,
                'meta' => $meta,
            ]);

            throw ValidationException::withMessages([
                'provider_reference' => [$this->bkashPayments->providerMessage(
                    $providerPayload,
                    'The payment could not be verified.',
                )],
            ]);
        }

        $result = $this->finalizeBkashPaymentIntent($intent, $providerPayload, $meta, 'bkash_confirm');
        $wallet = $this->walletFlow->walletFor($request->user(), $intent->currency);
        $displayBalance = (float) $this->walletFlow->displayBalance($wallet, $intent->currency);

        return response()->json([
            'intent' => [
                'intent_id' => $result['intent']->intent_id,
                'status' => 'CONFIRMED',
            ],
            'transaction' => $this->serializeTransaction($result['transaction']),
            'new_balance' => $displayBalance,
            'wallet' => [
                'new_balance' => $displayBalance,
            ],
        ]);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function addMoneyMethodCatalog(): array
    {
        $methods = [];

        foreach ([
            'USD' => ['min' => 5, 'max' => 2500],
            'USDT' => ['min' => 5, 'max' => 2500],
        ] as $currency => $limits) {
            // USDT comes in on the customer's own address on one of the networks offered: never
            // bought with taka or a card. It can go to the USDT balance, or to the USD balance one
            // to one, so it is offered under both. The method code stays USDT_TRC20, which the app
            // knows the method by.
            // On the USD balance both coins land (USDC only ever goes to USD), so it is offered as
            // stablecoins; on the USDT balance only USDT does.
            $coins = $currency === 'USD' ? UsdtNetworks::coins() : ['USDT'];
            $usdt = app(UsdtDepositService::class)->isConfigured() ? [
                'method_code' => 'USDT_TRC20',
                'currency' => $currency,
                'method' => ['name' => count($coins) > 1 ? 'Stablecoins' : 'USDT'],
                'coins' => $coins,
                'networks' => count($coins) > 1 ? UsdtNetworks::forApp() : UsdtNetworks::forApp('USDT'),
                'provider' => 'NyZen',
                'entry_currency' => 'USDT',
                'wallet_credit_currency' => $currency,
                'estimated_settlement' => 'A few minutes after the network confirms it',
                'min_amount' => (float) config('services.usdt.min_deposit', 5),
                'max_amount' => 0,
                'fee_percent' => (float) config('services.usdt.fee_percent', 1.5),
                'fee_fixed' => (float) config('services.usdt.fee_fixed', 0.2),
                'gateway' => 'usdt_address',
            ] : null;
            if ($currency === 'USDT') {
                if ($usdt !== null) {
                    $methods[] = $usdt;
                }

                continue;
            }

            // bKash is off unless turned back on: taka paid in stays in our bKash account, where
            // it can't pay for cards, which ZiiroPay settles from our account with it.
            if ((bool) config('services.bkash.add_money_enabled', false) && $this->bkashPayments->isConfigured()) {
                $methods[] = [
                    'method_code' => 'BKASH_PGW',
                    'currency' => $currency,
                    'method' => ['name' => 'bKash'],
                    'provider' => 'NyZen',
                    'estimated_settlement' => 'Instant',
                    'min_amount' => 1,
                    'max_amount' => 250000,
                    'fee_percent' => 0,
                    'fee_fixed' => 0,
                    'gateway' => 'bkash_pgw',
                    'entry_currency' => 'BDT',
                    'wallet_credit_currency' => $currency,
                    'payable_currency' => 'BDT',
                ];
            }
            // USD can take USDT too (after bKash, the way most customers pay).
            if ($usdt !== null) {
                $methods[] = $usdt;
            }

            // No card processor is connected (a crypto gateway comes next), so a card top-up could
            // only be confirmed on trust: it exists only as the developer's own shortcut.
            if (! DevMoney::allowed()) {
                continue;
            }

            $methods[] = [
                'method_code' => 'CARD_GATEWAY',
                'currency' => $currency,
                'method' => ['name' => 'Card Payment'],
                'provider' => 'NyZen',
                'estimated_settlement' => 'Instant',
                'min_amount' => $limits['min'],
                'max_amount' => $limits['max'],
                'fee_percent' => 0,
                'fee_fixed' => 0,
                'gateway' => 'mock',
            ];
        }

        return $methods;
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findAddMoneyMethod(string $methodCode, ?string $currency = null): ?array
    {
        foreach ($this->addMoneyMethodCatalog() as $item) {
            if (strtoupper((string) ($item['method_code'] ?? '')) !== strtoupper($methodCode)) {
                continue;
            }

            if ($currency !== null && strtoupper((string) ($item['currency'] ?? '')) !== strtoupper($currency)) {
                continue;
            }

            return $item;
        }

        return null;
    }

    /**
     * @param  array<string, mixed>  $method
     */
    private function shouldUseBkashGateway(array $method): bool
    {
        return $this->bkashPayments->isConfigured()
            && strtoupper((string) ($method['method_code'] ?? '')) === 'BKASH_PGW'
            && strtolower((string) ($method['gateway'] ?? '')) === 'bkash_pgw';
    }

    /**
     * @return array<string, mixed>
     */
    private function formatAddMoneyIntentStatusResponse(AddMoneyIntent $intent, ?Transaction $transaction = null): array
    {
        $transaction ??= $this->resolveAddMoneyIntentTransaction($intent);
        $wallet = $intent->user instanceof User
            ? $this->walletFlow->walletFor($intent->user, $intent->currency)
            : null;

        $response = [
            'intent' => [
                'intent_id' => $intent->intent_id,
                'status' => $intent->status,
                'amount' => (float) $intent->amount,
                'currency' => $intent->currency,
                'method_code' => $intent->method_code,
                'created_at' => optional($intent->created_at)?->toIso8601String(),
                'confirmed_at' => optional($intent->confirmed_at)?->toIso8601String(),
                'expires_at' => optional($intent->expires_at)?->toIso8601String(),
            ],
            'checkout' => $this->addMoneyIntentCheckoutFromMeta($intent),
        ];

        if ($transaction instanceof Transaction) {
            $response['transaction'] = $this->serializeTransaction($transaction);
            if ($wallet !== null) {
                $response['new_balance'] = (float) $this->walletFlow->displayBalance($wallet, $intent->currency);
                $response['wallet'] = [
                    'new_balance' => (float) $this->walletFlow->displayBalance($wallet, $intent->currency),
                ];
            }
        }

        return $response;
    }

    /**
     * @return array<string, mixed>
     */
    private function addMoneyIntentCheckoutFromMeta(AddMoneyIntent $intent): array
    {
        return [
            'required' => false,
            'type' => 'mock-confirm',
        ];
    }
}
