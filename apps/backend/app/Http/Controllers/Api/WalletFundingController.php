<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AddMoneyIntent;
use App\Models\BillPayment;
use App\Models\RequestMoney;
use App\Models\Transaction;
use App\Models\User;
use App\Services\BenefitCouponService;
use App\Services\BenefitOfferService;
use App\Services\BinanceWalletService;
use App\Services\BkashPaymentService;
use App\Services\DodoPaymentsService;
use App\Services\UserNotificationService;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;

class WalletFundingController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly DodoPaymentsService $dodoPayments,
        private readonly BkashPaymentService $bkashPayments,
        private readonly BinanceWalletService $binanceWallet,
        private readonly UserNotificationService $notifications,
        private readonly BenefitOfferService $benefitOffers,
        private readonly BenefitCouponService $benefitCoupons,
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
            'currency' => ['nullable', 'string', 'size:3'],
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

        if ($this->shouldUseDodoSdk($method)) {
            try {
                $paymentIntent = $this->dodoPayments->createAddMoneyPaymentIntent(
                    $request->user(),
                    $intent,
                );

                $meta = is_array($intent->meta) ? $intent->meta : [];
                $meta['gateway'] = 'dodo_payments_sdk';
                $meta['dodo'] = [
                    'payment_id' => $paymentIntent['payment_id'],
                    'payment_status' => $paymentIntent['payment_status'],
                    'mode' => $paymentIntent['mode'],
                ];

                $intent->update([
                    'meta' => $meta,
                    'provider_reference' => $paymentIntent['payment_id'],
                ]);

                $checkout = [
                    'required' => true,
                    'type' => 'native_sdk',
                    'provider' => 'dodo_payments',
                    'payment_id' => $paymentIntent['payment_id'],
                    'client_secret' => $paymentIntent['client_secret'],
                    'publishable_key' => $paymentIntent['publishable_key'],
                    'mode' => $paymentIntent['mode'],
                ];
            } catch (\Throwable $exception) {
                $meta = is_array($intent->meta) ? $intent->meta : [];
                $meta['gateway'] = 'dodo_payments_sdk';
                $meta['checkout_error'] = $exception->getMessage();
                $intent->update([
                    'status' => 'FAILED',
                    'meta' => $meta,
                ]);

                throw ValidationException::withMessages([
                    'method_code' => [$exception->getMessage()],
                ]);
            }
        } elseif ($this->shouldUseDodoCheckout($method)) {
            try {
                $returnUrl = $this->publicRoute('wallet.add-money.dodo.return', [
                    'intent_id' => $intent->intent_id,
                ]);

                $checkoutSession = $this->dodoPayments->createAddMoneyCheckoutSession(
                    $request->user(),
                    $intent,
                    $returnUrl,
                );

                $meta = is_array($intent->meta) ? $intent->meta : [];
                $meta['gateway'] = 'dodo_payments_checkout';
                $meta['dodo'] = [
                    'checkout_session_id' => $checkoutSession['checkout_session_id'],
                    'checkout_url' => $checkoutSession['checkout_url'],
                    'return_url' => $returnUrl,
                    'payment_status' => $checkoutSession['payment_status'],
                ];

                $intent->update([
                    'meta' => $meta,
                ]);

                $checkout = [
                    'required' => true,
                    'type' => 'hosted_checkout',
                    'provider' => 'dodo_payments',
                    'url' => $checkoutSession['checkout_url'],
                    'session_id' => $checkoutSession['checkout_session_id'],
                    'callback_url' => $returnUrl,
                ];
            } catch (\Throwable $exception) {
                $meta = is_array($intent->meta) ? $intent->meta : [];
                $meta['gateway'] = 'dodo_payments_checkout';
                $meta['checkout_error'] = $exception->getMessage();
                $intent->update([
                    'status' => 'FAILED',
                    'meta' => $meta,
                ]);

                throw ValidationException::withMessages([
                    'method_code' => [$exception->getMessage()],
                ]);
            }
        } elseif ($this->shouldUseBkashGateway($method)) {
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
        } elseif ($this->shouldUseBinanceDeposit($method)) {
            try {
                $depositCheckout = $this->buildBinanceDepositCheckout($request->user(), $intent);
                $meta = is_array($intent->meta) ? $intent->meta : [];
                $meta['gateway'] = 'binance_usdt_deposit';
                $meta['binance'] = $depositCheckout['meta'];

                $intent->update([
                    'meta' => $meta,
                    'expires_at' => $depositCheckout['expires_at'],
                ]);

                $checkout = $depositCheckout['checkout'];
            } catch (\Throwable $exception) {
                $meta = is_array($intent->meta) ? $intent->meta : [];
                $meta['gateway'] = 'binance_usdt_deposit';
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

        $meta = is_array($intent->meta) ? $intent->meta : [];
        if (($meta['gateway'] ?? '') === 'binance_usdt_deposit') {
            $synced = $this->syncBinanceAddMoneyIntent($intent);

            return response()->json(
                $this->formatAddMoneyIntentStatusResponse(
                    $synced['intent'],
                    $synced['transaction'] ?? null,
                ),
            );
        }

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

        $meta = is_array($intent->meta) ? $intent->meta : [];
        if (($meta['gateway'] ?? '') === 'binance_usdt_deposit') {
            return $this->addMoneyIntentStatus($request, $intentId);
        }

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
        if (str_starts_with((string) ($meta['gateway'] ?? ''), 'dodo_payments')) {
            return $this->confirmDodoPaymentIntent($request, $intent, $validated, $meta);
        }

        if ((string) ($meta['gateway'] ?? '') === 'bkash_pgw') {
            return $this->confirmBkashPaymentIntent($request, $intent, $validated, $meta);
        }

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

    public function addMoneyWebhook(Request $request): JsonResponse
    {
        $this->assertAddMoneyWebhookSecret($request);

        $validated = $request->validate([
            'intent_id' => ['required', 'string', 'max:80'],
            'status' => ['required', 'string', 'max:40'],
            'provider_reference' => ['nullable', 'string', 'max:120'],
            'amount' => ['nullable', 'numeric', 'min:0.01'],
            'currency' => ['nullable', 'string', 'size:3'],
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
        $amount = round((float) ($validated['amount'] ?? $intent->amount), 2);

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

    public function addMoneyHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'size:3'],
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

    public function dodoAddMoneyReturn(Request $request): Response
    {
        $status = strtoupper(trim((string) $request->query('status', 'PENDING')));
        $intentId = trim((string) $request->query('intent_id', ''));
        $paymentId = trim((string) $request->query('payment_id', ''));

        return $this->renderPaymentReturnPage(
            status: $status,
            intentId: $intentId,
            paymentId: $paymentId,
            channel: 'dodo',
        );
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

        if ($paymentId === '') {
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
            $result = $this->finalizeBkashPaymentIntent($intent, $providerPayload, $meta, 'bkash_callback');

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

    public function dodoAddMoneyWebhook(Request $request): JsonResponse
    {
        if (! $this->dodoPayments->isWebhookSecretConfigured()) {
            return response()->json([
                'message' => 'Dodo webhook secret is not configured.',
            ], 503);
        }

        $rawPayload = (string) $request->getContent();
        if (trim($rawPayload) === '') {
            return response()->json([
                'message' => 'Invalid webhook payload.',
            ], 422);
        }

        if (
            ! $this->dodoPayments->verifyWebhookSignature(
                rawPayload: $rawPayload,
                webhookId: $request->header('webhook-id'),
                timestamp: $request->header('webhook-timestamp'),
                signatureHeader: $request->header('webhook-signature'),
            )
        ) {
            return response()->json([
                'message' => 'Invalid webhook signature.',
            ], 401);
        }

        $payload = json_decode($rawPayload, true);
        if (! is_array($payload)) {
            return response()->json([
                'message' => 'Malformed webhook payload.',
            ], 422);
        }

        $eventId = trim((string) $request->header('webhook-id', ''));
        $eventHash = hash('sha256', $rawPayload);
        if ($this->hasProcessedDodoWebhook($eventId, $eventHash)) {
            return response()->json([
                'message' => 'Duplicate webhook ignored.',
            ], 202);
        }

        $eventType = strtolower(trim((string) data_get($payload, 'type', '')));
        $paymentPayload = is_array(data_get($payload, 'data')) ? (array) data_get($payload, 'data') : [];
        $payloadType = strtolower(trim((string) data_get($paymentPayload, 'payload_type', 'payment')));

        if (! str_starts_with($eventType, 'payment.') || ($payloadType !== '' && $payloadType !== 'payment')) {
            $this->markDodoWebhookProcessed($eventId, $eventHash);

            return response()->json([
                'message' => 'Webhook accepted. Event ignored.',
                'type' => $eventType,
            ], 202);
        }

        $intent = $this->resolveDodoIntentFromWebhookPayload($paymentPayload);
        if (! $intent instanceof AddMoneyIntent) {
            $this->markDodoWebhookProcessed($eventId, $eventHash);

            return response()->json([
                'message' => 'Webhook accepted. No matching add-money intent found.',
                'type' => $eventType,
            ], 202);
        }

        $result = $this->applyDodoWebhookToIntent(
            $intent,
            $eventType,
            $paymentPayload,
            $eventId,
            $eventHash,
        );

        $this->markDodoWebhookProcessed($eventId, $eventHash);

        return response()->json($result);
    }

    public function paymentCreate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'merchant' => ['required', 'string', 'max:140'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'reference' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:200'],
            'offer_id' => ['nullable'],
            'coupon_id' => ['nullable'],
            'coupon_code' => ['nullable', 'string', 'max:80'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $user = $request->user();
        $this->assertPin($user, (string) $validated['pin']);
        $wallet = $this->walletFlow->walletFor(
            $user,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );

        if (! empty($validated['offer_id']) && (! empty($validated['coupon_id']) || ! empty($validated['coupon_code']))) {
            throw ValidationException::withMessages([
                'offer_id' => ['Use either a payment offer or a coupon, not both.'],
            ]);
        }

        $amount = round((float) $validated['amount'], 2);
        $discount = 0.0;
        $couponPayload = null;
        $couponModel = null;
        $offerPayload = null;
        $offerModel = null;

        if (! empty($validated['offer_id'])) {
            $resolved = $this->benefitOffers->resolveOfferForPayment(
                $user,
                $validated['offer_id'],
                (string) $validated['merchant'],
                $amount,
                (string) ($wallet->requested_currency ?? $wallet->currency),
            );
            $offerModel = $resolved['offer'];
            $offerPayload = $resolved['payload'];
            $discount = round((float) ($resolved['discount_amount'] ?? 0), 2);
        } elseif (! empty($validated['coupon_id']) || ! empty($validated['coupon_code'])) {
            $resolvedCoupon = $this->benefitCoupons->resolveCouponForPayment(
                $user,
                $validated['coupon_id'] ?? null,
                $validated['coupon_code'] ?? null,
                $amount,
                (string) ($wallet->requested_currency ?? $wallet->currency),
            );
            $couponModel = $resolvedCoupon['coupon'];
            $couponPayload = $resolvedCoupon['payload'];
            $discount = round((float) ($resolvedCoupon['discount_amount'] ?? 0), 2);
            $couponPayload['original_amount'] = $amount;
        }

        $net = max($amount - $discount, 0);
        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'make_payment',
            'debit',
            $amount,
            0,
            -$net,
            $validated['note'] ?? 'Payment',
            [
                'merchant' => $validated['merchant'],
                'reference' => $validated['reference'] ?? null,
                'coupon_id' => $couponModel?->id,
                'coupon_code' => $couponPayload['coupon_code'] ?? null,
                'coupon_discount' => $couponPayload['coupon_discount'] ?? null,
                'original_amount' => $amount,
                'offer_id' => $offerModel?->id,
                'offer_title' => $offerPayload['title'] ?? null,
                'offer_code' => $offerPayload['claim_code'] ?? $offerPayload['code'] ?? null,
                'offer_discount' => $offerPayload !== null ? $discount : null,
                'counterparty' => [
                    'type' => 'MERCHANT',
                    'name' => $validated['merchant'],
                ],
            ],
        );

        if ($couponModel instanceof \App\Models\BenefitCoupon && is_array($couponPayload)) {
            $this->benefitCoupons->markRedeemed(
                $user,
                $couponModel,
                (string) $tx->tx_ref,
                $discount,
                [
                    'merchant' => (string) $validated['merchant'],
                    'currency' => (string) ($wallet->requested_currency ?? $wallet->currency),
                ],
            );
        }

        if ($offerModel instanceof \App\Models\BenefitOffer && is_array($offerPayload)) {
            $this->benefitOffers->markRedeemed(
                $user,
                $offerModel,
                (string) $tx->tx_ref,
                $discount,
                [
                    'merchant' => (string) $validated['merchant'],
                    'currency' => (string) ($wallet->requested_currency ?? $wallet->currency),
                ],
            );
        }

        return response()->json([
            'wallet' => [
                'payment' => [
                    'payment_id' => 'payment-'.$tx->id,
                    'amount' => $amount,
                    'discount_amount' => $discount,
                    'fee' => 0,
                    'net_amount' => $net,
                    'status' => 'COMPLETED',
                    'created_at' => optional($tx->created_at)?->toIso8601String(),
                    'merchant' => $validated['merchant'],
                    'reference' => $validated['reference'] ?? null,
                    'note' => $validated['note'] ?? null,
                    'coupon' => $couponPayload,
                    'offer' => $offerPayload !== null ? [
                        'offer_id' => $offerModel?->id,
                        'offer_title' => $offerPayload['title'] ?? null,
                        'offer_code' => $offerPayload['claim_code'] ?? $offerPayload['code'] ?? null,
                        'offer_discount' => $discount,
                        'original_amount' => $amount,
                    ] : null,
                ],
                'transaction' => $this->serializeTransaction($tx),
                'new_balance' => (float) $wallet->fresh()->balance,
            ],
            'receipt' => [
                'verification_hash' => hash('sha256', $tx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    public function paymentHistory(Request $request): JsonResponse
    {
        return $this->historyByType($request, 'make_payment', 'make_payments');
    }

    public function billPayCatalog(Request $request): JsonResponse
    {
        $walletSummary = $this->walletFlow->summarizeWallets($request->user());
        $recentBills = BillPayment::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->latest('id')
            ->limit(20)
            ->get()
            ->map(fn (BillPayment $row): array => $this->serializeBillPayRecentRow($row))
            ->filter(fn (array $item): bool => ! empty($item['biller']) && ! empty($item['account_number']))
            ->unique(fn (array $item): string => strtolower($item['biller'].'|'.$item['account_number']))
            ->values()
            ->take(8)
            ->all();

        return response()->json([
            'categories' => array_values($this->billPayCategoryCatalog()),
            'billers' => $this->billPayBillerCatalog(),
            'recent_bills' => $recentBills,
            'payout_currency' => 'BDT',
            'source' => [
                'wallet' => $walletSummary['wallet'],
                'wallets' => $walletSummary['wallets'],
                'supported_currencies' => $walletSummary['supported_currencies'],
                'active_currency' => $walletSummary['active_currency'],
            ],
            'wallets' => $walletSummary['wallets'],
            'supported_currencies' => $walletSummary['supported_currencies'],
            'active_currency' => $walletSummary['active_currency'],
        ]);
    }

    public function billPayPreview(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['required', 'string', 'max:80'],
            'biller_id' => ['nullable', 'string', 'max:120'],
            'biller' => ['nullable', 'string', 'max:120'],
            'account_number' => ['required', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'billing_month' => ['nullable', 'string', 'max:40'],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $quote = $this->buildBillPayQuote($request->user(), $validated, true);

        return response()->json([
            'category' => $quote['category'],
            'biller' => $quote['biller'],
            'customer_reference' => $quote['customer_reference'],
            'source' => $quote['source'],
            'quote' => $quote['quote'],
        ]);
    }

    public function billPayCreate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'category' => ['required', 'string', 'max:80'],
            'biller_id' => ['nullable', 'string', 'max:120'],
            'biller' => ['nullable', 'string', 'max:120'],
            'account_number' => ['required', 'string', 'max:120'],
            'amount' => ['required', 'numeric', 'min:1'],
            'pin' => ['required', 'string', 'min:4', 'max:12'],
            'billing_month' => ['nullable', 'string', 'max:40'],
            'customer_name' => ['nullable', 'string', 'max:120'],
            'note' => ['nullable', 'string', 'max:200'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $user = $request->user();
        $this->assertPin($user, (string) $validated['pin']);
        $quote = $this->buildBillPayQuote($user, $validated, true);
        /** @var \App\Models\Wallet $wallet */
        $wallet = $quote['wallet_model'];
        $biller = $quote['biller'];
        $sourceCurrency = (string) ($quote['quote']['source_currency'] ?? $wallet->currency);
        $sourceAmount = round((float) ($quote['quote']['source_amount'] ?? 0), 2);
        $sourceFee = round((float) ($quote['quote']['source_fee'] ?? 0), 2);
        $totalDebit = round((float) ($quote['quote']['total_debit'] ?? 0), 2);
        $billAmount = round((float) ($quote['quote']['payout_amount'] ?? 0), 2);
        $timeline = [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your bill payment request was submitted successfully.',
                'at' => now()->toIso8601String(),
                'state' => 'done',
            ],
            [
                'code' => 'bill_validation',
                'label' => 'Bill Validation',
                'description' => 'NyZen is validating the biller and customer reference.',
                'at' => null,
                'state' => 'active',
            ],
            [
                'code' => 'provider_processing',
                'label' => 'Provider Processing',
                'description' => 'The payment will be pushed to the selected Bangladesh biller.',
                'at' => null,
                'state' => 'todo',
            ],
            [
                'code' => 'completed',
                'label' => 'Completed',
                'description' => 'The biller confirms the bill as paid.',
                'at' => null,
                'state' => 'todo',
            ],
        ];
        $tx = $this->walletFlow->record(
            $user,
            $wallet,
            'bill_pay',
            'debit',
            $sourceAmount,
            $sourceFee,
            -$totalDebit,
            $validated['note'] ?? 'Bill payment submitted',
            [
                'category' => $validated['category'],
                'biller' => $biller['name'],
                'biller_id' => $biller['id'],
                'biller_code' => $biller['code'] ?? null,
                'account_number' => $validated['account_number'],
                'customer_name' => $validated['customer_name'] ?? null,
                'billing_month' => $validated['billing_month'] ?? null,
                'customer_reference_label' => $biller['account_label'] ?? 'Customer Number',
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'source_total_debit' => $totalDebit,
                'payout_currency' => 'BDT',
                'payout_amount' => $billAmount,
                'recipient_gets' => $billAmount,
                'fx_rate' => (float) ($quote['quote']['fx_rate'] ?? 1),
                'fx_label' => (string) ($quote['quote']['fx_label'] ?? ''),
                'settlement_eta' => (string) ($quote['quote']['settlement_eta'] ?? 'Processing within 30 minutes'),
                'timeline' => $timeline,
                'counterparty' => [
                    'type' => 'BILLER',
                    'name' => $biller['name'],
                ],
            ],
            'processing',
        );
        $billPayment = BillPayment::query()
            ->with('transaction')
            ->where('transaction_id', $tx->id)
            ->first();
        $displayBalance = (float) $this->walletFlow->displayBalance($wallet->fresh(), $sourceCurrency);

        return response()->json([
            'wallet' => [
                'bill_payment' => $billPayment instanceof BillPayment
                    ? $this->serializeBillPaymentRecord($billPayment)
                    : [
                        'bill_payment_id' => 'bill-'.$tx->id,
                        'amount' => $billAmount,
                        'bill_amount' => $billAmount,
                        'bill_currency' => 'BDT',
                        'wallet_debit_amount' => $totalDebit,
                        'wallet_debit_currency' => $sourceCurrency,
                        'fee' => $sourceFee,
                        'net_amount' => $billAmount,
                        'status' => 'PROCESSING',
                        'status_text' => 'Processing',
                        'created_at' => optional($tx->created_at)?->toIso8601String(),
                        'account_number' => $validated['account_number'],
                        'biller' => $biller['name'],
                        'category' => $validated['category'],
                        'timeline' => $timeline,
                    ],
                'transaction' => $this->serializeTransaction($tx),
                'new_balance' => $displayBalance,
            ],
            'preview' => $quote['quote'],
            'receipt' => [
                'verification_hash' => hash('sha256', $tx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    public function billPayHistory(Request $request): JsonResponse
    {
        return $this->historyByType($request, 'bill_pay', 'utility_bills');
    }

    public function requestMoneyCreate(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'recipient' => ['required', 'string', 'max:190'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'note' => ['nullable', 'string', 'max:200'],
            'expiry_minutes' => ['nullable', 'integer', 'min:1', 'max:10080'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $requester = $request->user();
        $recipient = $this->resolveRecipient((string) $validated['recipient']);
        if (! $recipient instanceof User) {
            throw ValidationException::withMessages([
                'recipient' => ['Recipient not found.'],
            ]);
        }
        if ($recipient->id === $requester->id) {
            throw ValidationException::withMessages([
                'recipient' => ['You cannot request money from your own account.'],
            ]);
        }
        if (strtolower(trim((string) $recipient->account_status)) !== 'active') {
            throw ValidationException::withMessages([
                'recipient' => ['Recipient account is not available for payments.'],
            ]);
        }

        $currency = $this->walletFlow->resolveCurrency(
            $requester,
            isset($validated['currency']) ? (string) $validated['currency'] : null,
        );
        $expiryMinutes = (int) ($validated['expiry_minutes'] ?? 1440);
        $requestMoney = RequestMoney::create([
            'reference' => $this->walletFlow->makeRef('REQ'),
            'requester_id' => $requester->id,
            'recipient_user_id' => $recipient->id,
            'recipient_identifier' => trim((string) $validated['recipient']),
            'amount' => round((float) $validated['amount'], 2),
            'currency' => $currency,
            'status' => 'PENDING',
            'note' => $validated['note'] ?? null,
            'meta' => [
                'created_via' => 'user_app',
                'expiry_minutes' => $expiryMinutes,
                'requester' => $this->serializeRequestMoneyParty($requester),
                'recipient' => $this->serializeRequestMoneyParty($recipient),
            ],
            'expires_at' => now()->addMinutes($expiryMinutes),
        ]);
        $requestMoney->loadMissing(['requester', 'recipient']);
        $payload = $this->serializeRequestMoney($requestMoney, 'sent');

        $requesterName = trim((string) $requester->name) !== ''
            ? trim((string) $requester->name)
            : '@'.ltrim(trim((string) $requester->username), '@');
        $amountText = number_format((float) $requestMoney->amount, 2, '.', '');
        $this->createRequestMoneyNotification(
            $recipient,
            'Money request received',
            "{$requesterName} requested {$amountText} {$currency} from you.",
            [
                'category' => 'request_money',
                'type' => 'request_received',
                'reference' => $requestMoney->reference,
                'request_id' => (string) $requestMoney->id,
                'amount' => (float) $requestMoney->amount,
                'currency' => $currency,
                'status' => 'PENDING',
            ],
        );

        return response()->json([
            'request' => $payload,
            'request_money' => $payload,
            'receipt' => [
                'verification_hash' => hash('sha256', $requestMoney->reference),
                'generated_at' => optional($requestMoney->created_at)?->toIso8601String(),
            ],
        ]);
    }

    public function requestMoneyHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $this->expireVisibleRequestMoneyFor($request->user());
        $query = RequestMoney::query()
            ->where('requester_id', $request->user()->id)
            ->with(['requester', 'recipient'])
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['currency'])) {
            $query->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }
        $rows = $query->paginate($limit);

        return response()->json([
            'request_moneys' => collect($rows->items())
                ->map(fn (RequestMoney $row): array => $this->serializeRequestMoney($row, 'sent'))
                ->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function requestMoneyReceivedHistory(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $this->expireVisibleRequestMoneyFor($request->user());
        $query = RequestMoney::query()
            ->where('recipient_user_id', $request->user()->id)
            ->with(['requester', 'recipient'])
            ->latest('id');
        if (! empty($validated['status'])) {
            $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['currency'])) {
            $query->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }
        $rows = $query->paginate($limit);

        return response()->json([
            'requested_moneys' => collect($rows->items())
                ->map(fn (RequestMoney $row): array => $this->serializeRequestMoney($row, 'received'))
                ->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    public function requestMoneyRespond(Request $request, string $requestId): JsonResponse
    {
        $validated = $request->validate([
            'action' => ['required', 'in:approve,reject'],
            'pin' => ['nullable', 'string', 'min:4', 'max:12'],
            'note' => ['nullable', 'string', 'max:200'],
        ]);

        $item = RequestMoney::query()
            ->with(['requester', 'recipient'])
            ->where('id', $requestId)
            ->where('recipient_user_id', $request->user()->id)
            ->firstOrFail();
        $item = $this->expireRequestMoneyIfNeeded($item);

        if (strtoupper((string) $item->status) !== 'PENDING') {
            $payload = $this->serializeRequestMoney($item, 'received');

            return response()->json([
                'request_id' => (string) $item->id,
                'request' => $payload,
                'request_money' => $payload,
                'action' => $validated['action'],
                'status' => strtoupper((string) $item->status),
            ]);
        }

        if ($validated['action'] === 'reject') {
            $meta = is_array($item->meta) ? $item->meta : [];
            $meta['response_action'] = 'reject';
            $meta['response_note'] = $validated['note'] ?? null;
            $item->update([
                'status' => 'REJECTED',
                'responded_at' => now(),
                'meta' => array_filter($meta, fn ($value) => $value !== null && $value !== ''),
            ]);
            $item->refresh();
            $payload = $this->serializeRequestMoney($item->loadMissing(['requester', 'recipient']), 'received');

            if ($item->requester instanceof User) {
                $payerName = trim((string) $request->user()->name) !== ''
                    ? trim((string) $request->user()->name)
                    : '@'.ltrim(trim((string) $request->user()->username), '@');
                $this->createRequestMoneyNotification(
                    $item->requester,
                    'Money request declined',
                    "{$payerName} declined your {$item->currency} money request.",
                    [
                        'category' => 'request_money',
                        'type' => 'request_rejected',
                        'reference' => $item->reference,
                        'request_id' => (string) $item->id,
                        'amount' => (float) $item->amount,
                        'currency' => (string) $item->currency,
                        'status' => 'REJECTED',
                    ],
                );
            }

            return response()->json([
                'request_id' => (string) $item->id,
                'request' => $payload,
                'request_money' => $payload,
                'action' => 'reject',
                'status' => 'REJECTED',
            ]);
        }

        $user = $request->user();
        $this->assertPin($user, (string) ($validated['pin'] ?? ''));
        $amount = (float) $item->amount;

        $payerWallet = $this->walletFlow->walletFor($user, (string) $item->currency);
        $debitTx = $this->walletFlow->record(
            $user,
            $payerWallet,
            'request_money_paid',
            'debit',
            $amount,
            0,
            -$amount,
            $validated['note'] ?? 'Request money payment',
            [
                'request_id' => $item->id,
                'counterparty' => [
                    'type' => 'USER',
                    'name' => optional($item->requester)->name,
                    'username' => optional($item->requester)->username,
                    'mobile' => optional($item->requester)->phone,
                ],
            ],
        );

        $creditTx = null;
        if ($item->requester) {
            $requesterWallet = $this->walletFlow->walletFor($item->requester, (string) $item->currency);
            $creditTx = $this->walletFlow->record(
                $item->requester,
                $requesterWallet,
                'request_money_received',
                'credit',
                $amount,
                0,
                $amount,
                'Request money received',
                [
                    'request_id' => $item->id,
                    'counterparty' => [
                        'type' => 'USER',
                        'name' => $user->name,
                        'username' => $user->username,
                        'mobile' => $user->phone,
                    ],
                ],
            );
        }

        $meta = is_array($item->meta) ? $item->meta : [];
        $meta['response_action'] = 'approve';
        $meta['response_note'] = $validated['note'] ?? null;
        $meta['payer_tx_ref'] = $debitTx->tx_ref;
        $meta['requester_tx_ref'] = $creditTx?->tx_ref;
        $item->update([
            'status' => 'APPROVED',
            'responded_at' => now(),
            'completed_at' => now(),
            'meta' => array_filter($meta, fn ($value) => $value !== null && $value !== ''),
        ]);
        $item->refresh();
        $payload = $this->serializeRequestMoney($item->loadMissing(['requester', 'recipient']), 'received');
        $newBalance = (float) $this->walletFlow->displayBalance($payerWallet->fresh(), (string) $item->currency);

        if ($item->requester instanceof User) {
            $payerName = trim((string) $user->name) !== ''
                ? trim((string) $user->name)
                : '@'.ltrim(trim((string) $user->username), '@');
            $amountText = number_format((float) $item->amount, 2, '.', '');
            $this->createRequestMoneyNotification(
                $item->requester,
                'Money request paid',
                "{$payerName} paid your request of {$amountText} {$item->currency}.",
                [
                    'category' => 'request_money',
                    'type' => 'request_paid',
                    'reference' => $item->reference,
                    'request_id' => (string) $item->id,
                    'amount' => (float) $item->amount,
                    'currency' => (string) $item->currency,
                    'status' => 'APPROVED',
                    'transaction_reference' => $creditTx?->tx_ref,
                ],
            );
        }

        return response()->json([
            'request_id' => (string) $item->id,
            'request' => $payload,
            'request_money' => $payload,
            'action' => 'approve',
            'status' => 'APPROVED',
            'currency' => (string) $item->currency,
            'transaction' => $this->serializeTransaction($debitTx),
            'new_balance' => $newBalance,
            'wallet' => [
                'new_balance' => $newBalance,
                'currency' => (string) $item->currency,
            ],
            'receipt' => [
                'verification_hash' => hash('sha256', $debitTx->tx_ref),
                'generated_at' => now()->toIso8601String(),
            ],
        ]);
    }

    /**
     * @param  array<string, mixed>  $validated
     * @param  array<string, mixed>  $meta
     */
    private function confirmDodoPaymentIntent(
        Request $request,
        AddMoneyIntent $intent,
        array $validated,
        array $meta,
    ): JsonResponse {
        $gateway = (string) ($meta['gateway'] ?? 'dodo_payments_sdk');
        $paymentId = trim((string) (
            $validated['provider_reference']
            ?? data_get($meta, 'dodo.payment_id')
            ?? ''
        ));
        $checkoutSessionId = trim((string) data_get($meta, 'dodo.checkout_session_id', ''));

        if ($paymentId === '' && $checkoutSessionId === '') {
            throw ValidationException::withMessages([
                'provider_reference' => ['Payment reference is required.'],
            ]);
        }

        $providerPayload = $gateway === 'dodo_payments_checkout'
            ? $this->resolveDodoCheckoutPayload($paymentId, $checkoutSessionId)
            : $this->resolveDodoPaymentPayload($paymentId, $checkoutSessionId);

        $paymentStatus = $this->dodoPayments->extractPaymentStatus($providerPayload);
        $resolvedPaymentId = $this->dodoPayments->extractPaymentId($providerPayload) ?? $paymentId;
        $providerReference = $resolvedPaymentId ?: $checkoutSessionId;

        $meta['gateway'] = $gateway;
        $meta['dodo'] = array_filter([
            'checkout_session_id' => $checkoutSessionId !== '' ? $checkoutSessionId : null,
            'payment_id' => $resolvedPaymentId !== '' ? $resolvedPaymentId : null,
            'payment_status' => $paymentStatus,
        ]) + [
            'last_verified_at' => now()->toIso8601String(),
        ];

        if ($this->dodoPayments->isFailedStatus($paymentStatus)) {
            $status = strtoupper($paymentStatus === 'canceled' ? 'CANCELLED' : $paymentStatus);
            $intent->update([
                'status' => $status,
                'provider_reference' => $providerReference,
                'meta' => $meta,
            ]);

            throw ValidationException::withMessages([
                'provider_reference' => ['The payment was not completed.'],
            ]);
        }

        if (! $this->dodoPayments->isSuccessfulStatus($paymentStatus)) {
            $intent->update([
                'status' => 'PROCESSING',
                'provider_reference' => $providerReference,
                'meta' => $meta,
            ]);

            $wallet = $this->walletFlow->walletFor($request->user(), $intent->currency);

            return response()->json([
                'intent' => [
                    'intent_id' => $intent->intent_id,
                    'status' => 'PROCESSING',
                ],
                'payment_status' => $paymentStatus,
                'new_balance' => (float) $wallet->balance,
                'wallet' => [
                    'new_balance' => (float) $wallet->balance,
                ],
            ]);
        }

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
            $validated['note'] ?? 'Top up via card payment',
            [
                'intent_id' => $intent->intent_id,
                'provider_reference' => $providerReference,
                'method_code' => $intent->method_code,
                'counterparty' => [
                    'type' => 'SYSTEM',
                    'name' => 'Card Payment',
                ],
                'gateway' => $gateway,
                'checkout_session_id' => $checkoutSessionId !== '' ? $checkoutSessionId : null,
                'payment_id' => $resolvedPaymentId !== '' ? $resolvedPaymentId : null,
            ],
        );

        $meta['transaction_ref'] = $tx->tx_ref;
        $meta['confirmed_via'] = $gateway === 'dodo_payments_sdk' ? 'dodo_sdk' : 'dodo_checkout';

        $intent->update([
            'status' => 'CONFIRMED',
            'provider_reference' => $providerReference,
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
        $paymentId = trim((string) (
            $validated['provider_reference']
            ?? data_get($meta, 'bkash.payment_id')
            ?? $intent->provider_reference
            ?? ''
        ));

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

    /**
     * Hosted checkout confirmations should prefer checkout-session lookup.
     *
     * @return array<string, mixed>
     */
    private function resolveDodoCheckoutPayload(string $paymentId, string $checkoutSessionId): array
    {
        if ($checkoutSessionId !== '') {
            return $this->dodoPayments->retrieveCheckoutSession($checkoutSessionId);
        }

        return $this->resolveDodoPaymentPayload($paymentId, $checkoutSessionId);
    }

    /**
     * @return array<string, mixed>
     */
    private function resolveDodoPaymentPayload(string $paymentId, string $checkoutSessionId): array
    {
        if ($paymentId !== '') {
            return $this->dodoPayments->retrievePayment($paymentId);
        }

        return $this->dodoPayments->retrieveCheckoutSession($checkoutSessionId);
    }

    /**
     * @param  array<string, mixed>  $paymentPayload
     * @return array<string, mixed>
     */
    private function applyDodoWebhookToIntent(
        AddMoneyIntent $intent,
        string $eventType,
        array $paymentPayload,
        string $eventId,
        string $eventHash,
    ): array {
        $paymentId = trim((string) data_get($paymentPayload, 'payment_id', ''));
        $checkoutSessionId = trim((string) data_get($paymentPayload, 'checkout_session_id', ''));
        $paymentStatus = $this->resolveDodoWebhookStatus($eventType, $paymentPayload);

        $meta = is_array($intent->meta) ? $intent->meta : [];
        $gateway = (string) ($meta['gateway'] ?? 'dodo_payments_checkout');
        $providerReference = $paymentId !== '' ? $paymentId : ($checkoutSessionId !== '' ? $checkoutSessionId : $intent->provider_reference);

        $meta['gateway'] = $gateway;
        $meta['dodo'] = array_filter([
            'payment_id' => $paymentId !== '' ? $paymentId : data_get($meta, 'dodo.payment_id'),
            'checkout_session_id' => $checkoutSessionId !== '' ? $checkoutSessionId : data_get($meta, 'dodo.checkout_session_id'),
            'payment_status' => $paymentStatus,
            'last_webhook_event_type' => $eventType,
            'last_webhook_event_id' => $eventId !== '' ? $eventId : null,
            'last_webhook_at' => now()->toIso8601String(),
        ], static fn ($value): bool => $value !== null && $value !== '');

        $meta = $this->appendWebhookHistory($meta, [
            'provider' => 'dodo_payments',
            'event_id' => $eventId !== '' ? $eventId : null,
            'event_hash' => $eventHash,
            'type' => $eventType,
            'status' => $paymentStatus,
            'payment_id' => $paymentId !== '' ? $paymentId : null,
            'checkout_session_id' => $checkoutSessionId !== '' ? $checkoutSessionId : null,
            'payload' => [
                'payment_id' => $paymentId !== '' ? $paymentId : null,
                'checkout_session_id' => $checkoutSessionId !== '' ? $checkoutSessionId : null,
                'status' => data_get($paymentPayload, 'status'),
                'metadata' => data_get($paymentPayload, 'metadata'),
                'total_amount' => data_get($paymentPayload, 'total_amount'),
                'currency' => data_get($paymentPayload, 'currency'),
            ],
            'at' => now()->toIso8601String(),
        ]);

        if ($intent->confirmed_at) {
            $intent->update([
                'provider_reference' => $providerReference,
                'meta' => $meta,
            ]);

            return [
                'message' => 'Webhook received. Intent already confirmed.',
                'intent_id' => $intent->intent_id,
                'status' => 'CONFIRMED',
            ];
        }

        if ($this->dodoPayments->isFailedStatus($paymentStatus)) {
            $status = strtoupper($paymentStatus === 'canceled' ? 'CANCELLED' : $paymentStatus);
            $intent->update([
                'status' => $status,
                'provider_reference' => $providerReference,
                'meta' => $meta,
            ]);

            return [
                'message' => 'Payment webhook processed as failed payment.',
                'intent_id' => $intent->intent_id,
                'status' => $status,
            ];
        }

        if (! $this->dodoPayments->isSuccessfulStatus($paymentStatus)) {
            $intent->update([
                'status' => 'PROCESSING',
                'provider_reference' => $providerReference,
                'meta' => $meta,
            ]);

            return [
                'message' => 'Payment webhook processed. Payment still pending.',
                'intent_id' => $intent->intent_id,
                'status' => 'PROCESSING',
            ];
        }

        $user = $intent->user;
        if (! $user instanceof User) {
            return [
                'message' => 'Webhook accepted. Linked user is invalid.',
                'intent_id' => $intent->intent_id,
                'status' => $intent->status,
            ];
        }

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
            'Top up via card payment',
            [
                'intent_id' => $intent->intent_id,
                'provider_reference' => $providerReference,
                'method_code' => $intent->method_code,
                'counterparty' => [
                    'type' => 'SYSTEM',
                    'name' => 'Card Payment',
                ],
                'gateway' => $gateway,
                'checkout_session_id' => $checkoutSessionId !== '' ? $checkoutSessionId : null,
                'payment_id' => $paymentId !== '' ? $paymentId : null,
            ],
        );

        $meta['transaction_ref'] = $tx->tx_ref;
        $meta['confirmed_via'] = 'dodo_webhook';

        $intent->update([
            'status' => 'CONFIRMED',
            'provider_reference' => $providerReference,
            'confirmed_at' => now(),
            'meta' => $meta,
        ]);

        return [
            'message' => 'Payment webhook processed successfully.',
            'intent_id' => $intent->intent_id,
            'status' => 'CONFIRMED',
            'transaction_ref' => $tx->tx_ref,
        ];
    }

    /**
     * @param  array<string, mixed>  $paymentPayload
     */
    private function resolveDodoWebhookStatus(string $eventType, array $paymentPayload): string
    {
        $status = strtolower(trim((string) data_get($paymentPayload, 'status', '')));
        if ($status !== '') {
            return $status;
        }

        return match (strtolower(trim($eventType))) {
            'payment.succeeded' => 'succeeded',
            'payment.failed' => 'failed',
            'payment.cancelled', 'payment.canceled' => 'cancelled',
            default => 'processing',
        };
    }

    /**
     * @param  array<string, mixed>  $paymentPayload
     */
    private function resolveDodoIntentFromWebhookPayload(array $paymentPayload): ?AddMoneyIntent
    {
        $intentId = trim((string) data_get($paymentPayload, 'metadata.intent_id', ''));
        if ($intentId !== '') {
            return AddMoneyIntent::query()
                ->where('intent_id', $intentId)
                ->latest('id')
                ->first();
        }

        $paymentId = trim((string) data_get($paymentPayload, 'payment_id', ''));
        $checkoutSessionId = trim((string) data_get($paymentPayload, 'checkout_session_id', ''));
        if ($paymentId === '' && $checkoutSessionId === '') {
            return null;
        }

        return AddMoneyIntent::query()
            ->where(function ($query) use ($paymentId, $checkoutSessionId): void {
                if ($paymentId !== '') {
                    $query->orWhere('provider_reference', $paymentId)
                        ->orWhere('meta->dodo->payment_id', $paymentId);
                }

                if ($checkoutSessionId !== '') {
                    $query->orWhere('provider_reference', $checkoutSessionId)
                        ->orWhere('meta->dodo->checkout_session_id', $checkoutSessionId);
                }
            })
            ->latest('id')
            ->first();
    }

    private function hasProcessedDodoWebhook(string $eventId, string $eventHash): bool
    {
        if ($eventId !== '' && Cache::has($this->dodoWebhookEventCacheKey($eventId))) {
            return true;
        }

        return Cache::has($this->dodoWebhookHashCacheKey($eventHash));
    }

    private function markDodoWebhookProcessed(string $eventId, string $eventHash): void
    {
        $ttl = now()->addDays(7);
        if ($eventId !== '') {
            Cache::put($this->dodoWebhookEventCacheKey($eventId), true, $ttl);
        }

        Cache::put($this->dodoWebhookHashCacheKey($eventHash), true, $ttl);
    }

    private function dodoWebhookEventCacheKey(string $eventId): string
    {
        return 'dodo:webhook:event:'.sha1($eventId);
    }

    private function dodoWebhookHashCacheKey(string $eventHash): string
    {
        return 'dodo:webhook:hash:'.$eventHash;
    }

    private function assertAddMoneyWebhookSecret(Request $request): void
    {
        $configured = trim((string) config('services.add_money.webhook_secret', ''));
        if ($configured === '') {
            return;
        }

        $incoming = trim((string) $request->header('X-Webhook-Secret'));
        if ($incoming === '' || ! hash_equals($configured, $incoming)) {
            abort(401, 'Invalid webhook secret.');
        }
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function addMoneyMethodCatalog(): array
    {
        $usesDodoSdk = $this->dodoPayments->isSdkConfigured();
        $usesDodoCheckout = $this->dodoPayments->isConfigured();
        $methods = [];

        foreach ([
            'USD' => ['min' => 5, 'max' => 2500],
            'EUR' => ['min' => 5, 'max' => 2500],
            'GBP' => ['min' => 5, 'max' => 2500],
            'BDT' => ['min' => 100, 'max' => 250000],
        ] as $currency => $limits) {
            if ($this->binanceWallet->isConfigured()) {
                $methods[] = [
                    'method_code' => 'BINANCE_USDT',
                    'currency' => $currency,
                    'method' => ['name' => 'Crypto Deposit'],
                    'provider' => 'NyZen',
                    'estimated_settlement' => 'Auto detect',
                    'min_amount' => $limits['min'],
                    'max_amount' => $limits['max'],
                    'fee_percent' => 0,
                    'fee_fixed' => 0,
                    'gateway' => 'binance_usdt_deposit',
                    'asset' => $this->binanceWallet->depositAsset(),
                    'network' => $this->binanceWallet->depositNetwork(),
                ];
            }

            if ($this->bkashPayments->isConfigured()) {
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

            $methods[] = [
                'method_code' => 'CARD_GATEWAY',
                'currency' => $currency,
                'method' => ['name' => 'Card Payment'],
                'provider' => 'NyZen',
                'estimated_settlement' => $usesDodoSdk ? 'Native sheet' : 'Instant',
                'min_amount' => $limits['min'],
                'max_amount' => $limits['max'],
                'fee_percent' => 0,
                'fee_fixed' => 0,
                'gateway' => $usesDodoSdk
                    ? 'dodo_payments_sdk'
                    : ($usesDodoCheckout ? 'dodo_payments_checkout' : 'mock'),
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
    private function shouldUseDodoSdk(array $method): bool
    {
        return $this->dodoPayments->isSdkConfigured()
            && strtoupper((string) ($method['method_code'] ?? '')) === 'CARD_GATEWAY'
            && strtolower((string) ($method['gateway'] ?? '')) === 'dodo_payments_sdk';
    }

    /**
     * @param  array<string, mixed>  $method
     */
    private function shouldUseDodoCheckout(array $method): bool
    {
        return $this->dodoPayments->isConfigured()
            && strtoupper((string) ($method['method_code'] ?? '')) === 'CARD_GATEWAY'
            && strtolower((string) ($method['gateway'] ?? '')) === 'dodo_payments_checkout';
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
     * @param  array<string, mixed>  $method
     */
    private function shouldUseBinanceDeposit(array $method): bool
    {
        return $this->binanceWallet->isConfigured()
            && strtoupper((string) ($method['method_code'] ?? '')) === 'BINANCE_USDT'
            && strtolower((string) ($method['gateway'] ?? '')) === 'binance_usdt_deposit';
    }

    /**
     * @return array{
     *   checkout:array<string, mixed>,
     *   meta:array<string, mixed>,
     *   expires_at:\Illuminate\Support\Carbon
     * }
     */
    private function buildBinanceDepositCheckout(User $user, AddMoneyIntent $intent): array
    {
        $asset = $this->binanceWallet->depositAsset();
        $network = $this->binanceWallet->depositNetwork();
        $addressPayload = $this->binanceWallet->getDepositAddress($asset, $network);
        $walletCreditAmount = round((float) $intent->amount, 2);
        $walletCreditCurrency = strtoupper((string) $intent->currency);
        $depositAmount = round($this->walletFlow->convertAmount($walletCreditAmount, $walletCreditCurrency, 'USD'), 2);

        if ($depositAmount <= 0) {
            throw new \RuntimeException('Unable to prepare the crypto deposit amount.');
        }

        $expiresAt = now()->addMinutes($this->binanceWallet->depositWindowMinutes());
        $address = trim((string) ($addressPayload['address'] ?? ''));
        if ($address === '') {
            throw new \RuntimeException('A deposit address is unavailable right now.');
        }

        $addressTag = trim((string) ($addressPayload['address_tag'] ?? ''));
        $qrValue = $address;
        if ($addressTag !== '') {
            $qrValue .= '?memo='.$addressTag;
        }

        $meta = [
            'asset' => $asset,
            'network' => $network,
            'address' => $address,
            'address_tag' => $addressTag,
            'explorer_url' => trim((string) ($addressPayload['url'] ?? '')),
            'deposit_amount' => number_format($depositAmount, 2, '.', ''),
            'wallet_credit_amount' => $walletCreditAmount,
            'wallet_credit_currency' => $walletCreditCurrency,
            'qr_value' => $qrValue,
            'expires_at' => $expiresAt->toIso8601String(),
            'created_ms' => (int) ($intent->created_at?->valueOf() ?? now()->valueOf()),
            'status_message' => 'Waiting for your USDT deposit.',
            'review_required' => false,
            'last_checked_at' => null,
        ];

        return [
            'checkout' => [
                'required' => true,
                'type' => 'crypto_deposit',
                'provider' => 'binance',
                'asset' => $asset,
                'network' => $network,
                'address' => $address,
                'address_tag' => $addressTag,
                'deposit_amount' => $meta['deposit_amount'],
                'deposit_currency' => $asset,
                'wallet_credit_amount' => $walletCreditAmount,
                'wallet_credit_currency' => $walletCreditCurrency,
                'qr_value' => $qrValue,
                'explorer_url' => $meta['explorer_url'],
                'expires_at' => $meta['expires_at'],
                'status_message' => $meta['status_message'],
                'review_required' => false,
                'instructions' => [
                    'Send only '.$asset.' on the '.$network.' network.',
                    'Use the exact amount shown to help NyZen detect the deposit automatically.',
                    'Wallet credit starts after the deposit is confirmed.',
                ],
            ],
            'meta' => $meta,
            'expires_at' => $expiresAt,
        ];
    }

    /**
     * @return array{intent:AddMoneyIntent, transaction:?Transaction}
     */
    private function syncBinanceAddMoneyIntent(AddMoneyIntent $intent): array
    {
        $transaction = $this->resolveAddMoneyIntentTransaction($intent);
        if ($intent->confirmed_at || strtoupper((string) $intent->status) === 'CONFIRMED') {
            return [
                'intent' => $intent->fresh(),
                'transaction' => $transaction,
            ];
        }

        $meta = is_array($intent->meta) ? $intent->meta : [];
        $binance = is_array($meta['binance'] ?? null) ? $meta['binance'] : [];
        if ($binance === []) {
            throw new \RuntimeException('Deposit details are missing for this add money request.');
        }

        if ($intent->expires_at && $intent->expires_at->isPast()) {
            $binance['status_message'] = 'Deposit window expired. Start a new crypto top up.';
            $binance['last_checked_at'] = now()->toIso8601String();
            $meta['binance'] = $binance;
            $intent->update([
                'status' => 'EXPIRED',
                'meta' => $meta,
            ]);

            return [
                'intent' => $intent->fresh(),
                'transaction' => null,
            ];
        }

        $history = $this->binanceWallet->getDepositHistory(
            (string) ($binance['asset'] ?? $this->binanceWallet->depositAsset()),
            1,
            max(((int) ($binance['created_ms'] ?? 0)) - 60000, 0),
        );

        $matches = array_values(array_filter($history, fn (array $row): bool => $this->binanceDepositMatchesIntent($row, $binance)));
        $matches = array_values(array_filter($matches, fn (array $row): bool => ! $this->isBinanceDepositAlreadyLinked($intent, (string) ($row['txId'] ?? ''))));

        $binance['last_checked_at'] = now()->toIso8601String();

        if (count($matches) === 1) {
            $match = $matches[0];
            $user = $intent->user;
            if (! $user instanceof User) {
                throw ValidationException::withMessages([
                    'intent_id' => ['Intent user is invalid.'],
                ]);
            }

            $wallet = $this->walletFlow->walletFor($user, $intent->currency);
            $walletCreditAmount = round((float) $intent->amount, 2);
            $providerReference = trim((string) ($match['txId'] ?? $match['id'] ?? ''));

            $tx = $this->walletFlow->record(
                $user,
                $wallet,
                'add_money',
                'credit',
                $walletCreditAmount,
                0,
                $walletCreditAmount,
                $intent->note ?? 'Top up via crypto deposit',
                [
                    'intent_id' => $intent->intent_id,
                    'provider_reference' => $providerReference !== '' ? $providerReference : null,
                    'method_code' => $intent->method_code,
                    'asset_amount' => (string) ($match['amount'] ?? ($binance['deposit_amount'] ?? '')),
                    'asset_currency' => (string) ($binance['asset'] ?? 'USDT'),
                    'network' => (string) ($binance['network'] ?? ''),
                    'counterparty' => [
                        'type' => 'SYSTEM',
                        'name' => 'Crypto Deposit',
                    ],
                ],
            );

            $binance['status_message'] = 'Deposit confirmed and wallet credited.';
            $binance['review_required'] = false;
            $binance['matched_at'] = now()->toIso8601String();
            $binance['matched_tx_id'] = $providerReference;
            $binance['matched_amount'] = (string) ($match['amount'] ?? ($binance['deposit_amount'] ?? ''));
            $meta['binance'] = $binance;
            $meta['transaction_ref'] = $tx->tx_ref;
            $meta['confirmed_via'] = 'binance_deposit_poll';

            $intent->update([
                'status' => 'CONFIRMED',
                'provider_reference' => $providerReference !== '' ? $providerReference : null,
                'confirmed_at' => now(),
                'meta' => $meta,
            ]);

            return [
                'intent' => $intent->fresh(),
                'transaction' => $tx,
            ];
        }

        if (count($matches) > 1) {
            $binance['status_message'] = 'Matching deposit found, but it requires review before wallet credit.';
            $binance['review_required'] = true;
            $meta['binance'] = $binance;
            $intent->update([
                'status' => 'PROCESSING',
                'meta' => $meta,
            ]);

            return [
                'intent' => $intent->fresh(),
                'transaction' => null,
            ];
        }

        $binance['status_message'] = 'Waiting for your USDT deposit.';
        $binance['review_required'] = false;
        $meta['binance'] = $binance;
        $intent->update([
            'status' => 'PENDING',
            'meta' => $meta,
        ]);

        return [
            'intent' => $intent->fresh(),
            'transaction' => null,
        ];
    }

    /**
     * @param  array<string, mixed>  $row
     * @param  array<string, mixed>  $binance
     */
    private function binanceDepositMatchesIntent(array $row, array $binance): bool
    {
        $asset = strtoupper(trim((string) ($row['coin'] ?? '')));
        $network = strtoupper(trim((string) ($row['network'] ?? '')));
        $address = trim((string) ($row['address'] ?? ''));
        $addressTag = trim((string) ($row['addressTag'] ?? ''));
        $status = (int) ($row['status'] ?? 0);
        $insertTime = (int) ($row['insertTime'] ?? 0);
        $expectedAmount = number_format((float) ($binance['deposit_amount'] ?? 0), 2, '.', '');
        $expectedAddress = trim((string) ($binance['address'] ?? ''));
        $expectedTag = trim((string) ($binance['address_tag'] ?? ''));
        $expectedAsset = strtoupper(trim((string) ($binance['asset'] ?? 'USDT')));
        $expectedNetwork = strtoupper(trim((string) ($binance['network'] ?? '')));
        $createdMs = (int) ($binance['created_ms'] ?? 0);
        $rowAmount = number_format((float) ($row['amount'] ?? 0), 2, '.', '');

        if ($status !== 1) {
            return false;
        }

        if ($asset !== $expectedAsset || $network !== $expectedNetwork) {
            return false;
        }

        if ($expectedAddress === '' || $address !== $expectedAddress) {
            return false;
        }

        if ($expectedTag !== '' && $addressTag !== $expectedTag) {
            return false;
        }

        if ($rowAmount !== $expectedAmount) {
            return false;
        }

        return $createdMs <= 0 || $insertTime >= ($createdMs - 60000);
    }

    private function isBinanceDepositAlreadyLinked(AddMoneyIntent $intent, string $txId): bool
    {
        $reference = trim($txId);
        if ($reference === '') {
            return false;
        }

        return AddMoneyIntent::query()
            ->where('provider_reference', $reference)
            ->where('id', '!=', $intent->id)
            ->exists();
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
        $meta = is_array($intent->meta) ? $intent->meta : [];
        $gateway = (string) ($meta['gateway'] ?? '');

        if ($gateway === 'binance_usdt_deposit' && is_array($meta['binance'] ?? null)) {
            $binance = $meta['binance'];

            return [
                'required' => true,
                'type' => 'crypto_deposit',
                'provider' => 'binance',
                'asset' => (string) ($binance['asset'] ?? 'USDT'),
                'network' => (string) ($binance['network'] ?? ''),
                'address' => (string) ($binance['address'] ?? ''),
                'address_tag' => (string) ($binance['address_tag'] ?? ''),
                'deposit_amount' => (string) ($binance['deposit_amount'] ?? '0.00'),
                'deposit_currency' => (string) ($binance['asset'] ?? 'USDT'),
                'wallet_credit_amount' => (float) ($binance['wallet_credit_amount'] ?? $intent->amount),
                'wallet_credit_currency' => (string) ($binance['wallet_credit_currency'] ?? $intent->currency),
                'qr_value' => (string) ($binance['qr_value'] ?? ''),
                'explorer_url' => (string) ($binance['explorer_url'] ?? ''),
                'expires_at' => (string) ($binance['expires_at'] ?? optional($intent->expires_at)?->toIso8601String()),
                'status_message' => (string) ($binance['status_message'] ?? ''),
                'review_required' => (bool) ($binance['review_required'] ?? false),
                'matched_tx_id' => $binance['matched_tx_id'] ?? null,
                'instructions' => [
                    'Send only '.(string) ($binance['asset'] ?? 'USDT').' on the '.(string) ($binance['network'] ?? '').' network.',
                    'Use the exact amount shown to help NyZen detect the deposit automatically.',
                    'Wallet credit starts after the deposit is confirmed.',
                ],
            ];
        }

        return [
            'required' => false,
            'type' => 'mock-confirm',
        ];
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

    private function expireVisibleRequestMoneyFor(User $user): void
    {
        RequestMoney::query()
            ->whereRaw('UPPER(status) = ?', ['PENDING'])
            ->whereNotNull('expires_at')
            ->where('expires_at', '<', now())
            ->where(function ($builder) use ($user): void {
                $builder->where('requester_id', $user->id)
                    ->orWhere('recipient_user_id', $user->id);
            })
            ->update([
                'status' => 'EXPIRED',
                'responded_at' => now(),
            ]);
    }

    private function expireRequestMoneyIfNeeded(RequestMoney $item): RequestMoney
    {
        if (strtoupper(trim((string) $item->status)) !== 'PENDING') {
            return $item;
        }

        if (! $item->expires_at || ! $item->expires_at->isPast()) {
            return $item;
        }

        $item->update([
            'status' => 'EXPIRED',
            'responded_at' => now(),
        ]);

        return $item->fresh(['requester', 'recipient']);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeRequestMoney(RequestMoney $item, string $direction): array
    {
        $meta = is_array($item->meta) ? $item->meta : [];
        $requester = $this->serializeRequestMoneyParty(
            $item->requester,
            is_array($meta['requester'] ?? null) ? $meta['requester'] : null,
        );
        $recipient = $this->serializeRequestMoneyParty(
            $item->recipient,
            is_array($meta['recipient'] ?? null) ? $meta['recipient'] : null,
        );
        $status = strtoupper(trim((string) $item->status));
        $payerTransactionReference = trim((string) ($meta['payer_tx_ref'] ?? ''));
        $requesterTransactionReference = trim((string) ($meta['requester_tx_ref'] ?? ''));

        return [
            'id' => (string) $item->id,
            'reference' => (string) $item->reference,
            'trx' => (string) $item->reference,
            'amount' => (float) $item->amount,
            'fee' => 0,
            'final_amount' => (float) $item->amount,
            'total_amount' => (float) $item->amount,
            'currency' => strtoupper((string) $item->currency),
            'status' => $status,
            'status_text' => $this->formatRequestMoneyStatus($status),
            'details' => $this->requestMoneyCounterpartyText($direction, $requester, $recipient, $item),
            'note' => $item->note,
            'created_at' => optional($item->created_at)?->toIso8601String(),
            'created_at_diff' => $item->created_at?->diffForHumans(),
            'expires_at' => optional($item->expires_at)?->toIso8601String(),
            'responded_at' => optional($item->responded_at)?->toIso8601String(),
            'completed_at' => optional($item->completed_at)?->toIso8601String(),
            'is_pending' => $status === 'PENDING',
            'is_expired' => $status === 'EXPIRED',
            'is_actionable' => $direction === 'received' && $status === 'PENDING',
            'requester' => $requester,
            'recipient' => $recipient,
            'counterparty' => $direction === 'received' ? $requester : $recipient,
            'transaction_reference' => $direction === 'received'
                ? $payerTransactionReference
                : ($requesterTransactionReference !== '' ? $requesterTransactionReference : $payerTransactionReference),
            'payer_transaction_reference' => $payerTransactionReference !== '' ? $payerTransactionReference : null,
            'requester_transaction_reference' => $requesterTransactionReference !== '' ? $requesterTransactionReference : null,
            'verification_hash' => hash('sha256', (string) $item->reference),
            'status_lifecycle' => $this->buildRequestMoneyLifecycle($item, $status),
        ];
    }

    /**
     * @param  array<string, mixed>|null  $fallback
     * @return array<string, mixed>|null
     */
    private function serializeRequestMoneyParty(?User $user, ?array $fallback = null): ?array
    {
        if ($user instanceof User) {
            $username = trim((string) $user->username);
            $mobile = trim((string) $user->phone);

            return [
                'user_id' => (string) $user->id,
                'display_name' => trim((string) $user->name),
                'username' => $username !== '' ? '@'.ltrim($username, '@') : null,
                'mobile' => $mobile !== '' ? $mobile : null,
                'email' => trim((string) $user->email) !== '' ? trim((string) $user->email) : null,
                'identifier' => $username !== '' ? '@'.ltrim($username, '@') : ($mobile !== '' ? $mobile : null),
                'account_status' => trim((string) $user->account_status) !== '' ? trim((string) $user->account_status) : null,
                'avatar_url' => $user->profile_photo_path ?: null,
            ];
        }

        if ($fallback === null) {
            return null;
        }

        return [
            'user_id' => isset($fallback['user_id']) ? (string) $fallback['user_id'] : null,
            'display_name' => isset($fallback['display_name']) ? trim((string) $fallback['display_name']) : null,
            'username' => isset($fallback['username']) ? trim((string) $fallback['username']) : null,
            'mobile' => isset($fallback['mobile']) ? trim((string) $fallback['mobile']) : null,
            'email' => isset($fallback['email']) ? trim((string) $fallback['email']) : null,
            'identifier' => isset($fallback['identifier']) ? trim((string) $fallback['identifier']) : null,
            'account_status' => isset($fallback['account_status']) ? trim((string) $fallback['account_status']) : null,
            'avatar_url' => $fallback['avatar_url'] ?? null,
        ];
    }

    private function requestMoneyCounterpartyText(
        string $direction,
        ?array $requester,
        ?array $recipient,
        RequestMoney $item,
    ): string {
        $party = $direction === 'received' ? $requester : $recipient;
        $displayName = trim((string) ($party['display_name'] ?? ''));
        $identifier = trim((string) ($party['identifier'] ?? ''));
        $fallback = trim((string) $item->recipient_identifier);
        $resolved = $displayName !== '' ? $displayName : ($identifier !== '' ? $identifier : $fallback);

        if ($direction === 'received') {
            return $resolved !== '' ? "Requested by {$resolved}" : 'Incoming money request';
        }

        return $resolved !== '' ? "Requested from {$resolved}" : 'Outgoing money request';
    }

    /**
     * @return list<array<string, string|null>>
     */
    private function buildRequestMoneyLifecycle(RequestMoney $item, string $status): array
    {
        $rows = [[
            'status' => 'PENDING',
            'label' => 'Request created',
            'at' => optional($item->created_at)?->toIso8601String(),
        ]];

        if ($item->expires_at) {
            $rows[] = [
                'status' => 'EXPIRES',
                'label' => 'Expires at',
                'at' => optional($item->expires_at)?->toIso8601String(),
            ];
        }

        if ($status === 'REJECTED') {
            $rows[] = [
                'status' => 'REJECTED',
                'label' => 'Request rejected',
                'at' => optional($item->responded_at)?->toIso8601String(),
            ];
        } elseif ($status === 'APPROVED') {
            $rows[] = [
                'status' => 'APPROVED',
                'label' => 'Request approved',
                'at' => optional($item->responded_at)?->toIso8601String(),
            ];
            $rows[] = [
                'status' => 'COMPLETED',
                'label' => 'Wallet settled',
                'at' => optional($item->completed_at ?? $item->responded_at)?->toIso8601String(),
            ];
        } elseif ($status === 'EXPIRED') {
            $rows[] = [
                'status' => 'EXPIRED',
                'label' => 'Request expired',
                'at' => optional($item->responded_at ?? $item->expires_at)?->toIso8601String(),
            ];
        }

        return $rows;
    }

    private function formatRequestMoneyStatus(string $status): string
    {
        return match (strtoupper(trim($status))) {
            'APPROVED' => 'Paid',
            'REJECTED' => 'Declined',
            'EXPIRED' => 'Expired',
            default => 'Pending',
        };
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function createRequestMoneyNotification(User $user, string $title, string $message, array $meta = []): void
    {
        $this->notifications->notify(
            $user,
            $title,
            $message,
            $meta,
            [
                'category' => 'transactions',
                'type' => (string) ($meta['type'] ?? 'request_money'),
                'email_subject' => $title,
            ],
        );
    }

    private function resolveRecipient(string $identifier): ?User
    {
        $value = trim($identifier);
        if ($value === '') {
            return null;
        }

        $email = strtolower($value);
        $username = strtolower(ltrim($value, '@'));
        $plainPhone = ltrim($value, '+');

        return User::query()
            ->where(function ($builder) use ($email, $username, $value, $plainPhone): void {
                $builder->where('email', $email)
                    ->orWhereRaw('LOWER(username) = ?', [$username])
                    ->orWhere('phone', $value)
                    ->orWhereRaw("REPLACE(phone, '+', '') = ?", [$plainPhone]);
            })
            ->first();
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

    private function assertPin(User $user, string $pin): void
    {
        if (! $user->transaction_pin) {
            return;
        }

        if ($pin === '' || ! Hash::check($pin, (string) $user->transaction_pin)) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction pin.'],
            ]);
        }
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function billPayCategoryCatalog(): array
    {
        return [
            'electricity' => [
                'id' => 'electricity',
                'name' => 'Electricity',
                'icon' => 'flash-outline',
                'color' => '#F97316',
                'description' => 'Postpaid and prepaid electricity bills in Bangladesh.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'gas' => [
                'id' => 'gas',
                'name' => 'Gas',
                'icon' => 'flame-outline',
                'color' => '#EF4444',
                'description' => 'Residential and commercial gas utility bills.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'water' => [
                'id' => 'water',
                'name' => 'Water',
                'icon' => 'water-outline',
                'color' => '#0EA5E9',
                'description' => 'Water and city utility bills.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'internet' => [
                'id' => 'internet',
                'name' => 'Internet',
                'icon' => 'wifi-outline',
                'color' => '#6366F1',
                'description' => 'Bangladesh ISP and broadband subscriptions.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
            'tv' => [
                'id' => 'tv',
                'name' => 'TV',
                'icon' => 'tv-outline',
                'color' => '#22C55E',
                'description' => 'DTH and TV subscription bills.',
                'currency' => 'BDT',
                'country_code' => 'BD',
            ],
        ];
    }

    /**
     * @return array<string, list<array<string, mixed>>>
     */
    private function billPayBillerCatalog(): array
    {
        return [
            'electricity' => [
                [
                    'id' => 'dpdc',
                    'category' => 'electricity',
                    'name' => 'DPDC',
                    'code' => 'DPDC',
                    'account_label' => 'Consumer Number',
                    'account_placeholder' => 'Enter DPDC consumer number',
                    'field_hint' => 'Use the consumer number printed on your DPDC bill.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'desco',
                    'category' => 'electricity',
                    'name' => 'DESCO',
                    'code' => 'DESCO',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter DESCO customer number',
                    'field_hint' => 'Use your DESCO customer number exactly as printed.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'nesco',
                    'category' => 'electricity',
                    'name' => 'NESCO',
                    'code' => 'NESCO',
                    'account_label' => 'Consumer Number',
                    'account_placeholder' => 'Enter NESCO consumer number',
                    'field_hint' => 'Use the consumer number from your NESCO invoice.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'breb',
                    'category' => 'electricity',
                    'name' => 'BREB',
                    'code' => 'BREB',
                    'account_label' => 'Meter Number',
                    'account_placeholder' => 'Enter BREB meter number',
                    'field_hint' => 'Use the BREB meter number linked to your bill.',
                    'min_amount' => 100,
                    'max_amount' => 50000,
                    'fee_bdt' => 12,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => true,
                ],
            ],
            'gas' => [
                [
                    'id' => 'titas',
                    'category' => 'gas',
                    'name' => 'Titas Gas',
                    'code' => 'TITAS',
                    'account_label' => 'Customer Code',
                    'account_placeholder' => 'Enter Titas customer code',
                    'field_hint' => 'Use the customer code printed on your Titas bill.',
                    'min_amount' => 100,
                    'max_amount' => 30000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 30 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'karnaphuli',
                    'category' => 'gas',
                    'name' => 'Karnaphuli Gas',
                    'code' => 'KGL',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter Karnaphuli customer number',
                    'field_hint' => 'Use the customer number shown on the gas bill.',
                    'min_amount' => 100,
                    'max_amount' => 30000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'bakhrabad',
                    'category' => 'gas',
                    'name' => 'Bakhrabad Gas',
                    'code' => 'BGL',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter Bakhrabad customer number',
                    'field_hint' => 'Use the customer number linked to your Bakhrabad account.',
                    'min_amount' => 100,
                    'max_amount' => 30000,
                    'fee_bdt' => 10,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
            ],
            'water' => [
                [
                    'id' => 'dhaka_wasa',
                    'category' => 'water',
                    'name' => 'Dhaka WASA',
                    'code' => 'DWASA',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter Dhaka WASA customer number',
                    'field_hint' => 'Use the WASA customer number from your utility invoice.',
                    'min_amount' => 50,
                    'max_amount' => 20000,
                    'fee_bdt' => 8,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'chattogram_wasa',
                    'category' => 'water',
                    'name' => 'Chattogram WASA',
                    'code' => 'CWASA',
                    'account_label' => 'Holding Number',
                    'account_placeholder' => 'Enter Chattogram WASA holding number',
                    'field_hint' => 'Use the holding or customer number from your bill.',
                    'min_amount' => 50,
                    'max_amount' => 20000,
                    'fee_bdt' => 8,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
                [
                    'id' => 'khulna_wasa',
                    'category' => 'water',
                    'name' => 'Khulna WASA',
                    'code' => 'KWASA',
                    'account_label' => 'Customer Number',
                    'account_placeholder' => 'Enter Khulna WASA customer number',
                    'field_hint' => 'Use the customer number printed on your Khulna WASA bill.',
                    'min_amount' => 50,
                    'max_amount' => 20000,
                    'fee_bdt' => 8,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 45 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => true,
                ],
            ],
            'internet' => [
                [
                    'id' => 'link3',
                    'category' => 'internet',
                    'name' => 'Link3',
                    'code' => 'LINK3',
                    'account_label' => 'Customer ID',
                    'account_placeholder' => 'Enter Link3 customer ID',
                    'field_hint' => 'Use the customer ID from your ISP invoice or app.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'amber_it',
                    'category' => 'internet',
                    'name' => 'Amber IT',
                    'code' => 'AMBERIT',
                    'account_label' => 'Customer ID',
                    'account_placeholder' => 'Enter Amber IT customer ID',
                    'field_hint' => 'Use your Amber IT customer ID exactly as issued.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'carnival',
                    'category' => 'internet',
                    'name' => 'Carnival Internet',
                    'code' => 'CARNIVAL',
                    'account_label' => 'Customer ID',
                    'account_placeholder' => 'Enter Carnival customer ID',
                    'field_hint' => 'Use the customer identifier shown on your Carnival invoice.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'dot_internet',
                    'category' => 'internet',
                    'name' => 'Dot Internet',
                    'code' => 'DOTINTERNET',
                    'account_label' => 'Subscriber ID',
                    'account_placeholder' => 'Enter Dot Internet subscriber ID',
                    'field_hint' => 'Use the subscriber ID from your Dot Internet account.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 15,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => true,
                    'supports_billing_month' => false,
                ],
            ],
            'tv' => [
                [
                    'id' => 'akash_dth',
                    'category' => 'tv',
                    'name' => 'Akash DTH',
                    'code' => 'AKASH',
                    'account_label' => 'Subscriber ID',
                    'account_placeholder' => 'Enter Akash subscriber ID',
                    'field_hint' => 'Use the Akash subscriber ID shown in your account.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 12,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => false,
                ],
                [
                    'id' => 'realvu',
                    'category' => 'tv',
                    'name' => 'RealVU',
                    'code' => 'REALVU',
                    'account_label' => 'Subscriber ID',
                    'account_placeholder' => 'Enter RealVU subscriber ID',
                    'field_hint' => 'Use the RealVU subscriber identifier from your invoice.',
                    'min_amount' => 200,
                    'max_amount' => 15000,
                    'fee_bdt' => 12,
                    'currency' => 'BDT',
                    'country_code' => 'BD',
                    'settlement_eta' => 'Processing within 20 minutes',
                    'supports_customer_name' => false,
                    'supports_billing_month' => false,
                ],
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function resolveBillPayCategory(string $value): array
    {
        $normalized = Str::lower(trim($value));
        $categories = $this->billPayCategoryCatalog();

        foreach ($categories as $category) {
            $id = Str::lower(trim((string) ($category['id'] ?? '')));
            $name = Str::lower(trim((string) ($category['name'] ?? '')));
            if ($normalized !== '' && ($normalized === $id || $normalized === $name)) {
                return $category;
            }
        }

        throw ValidationException::withMessages([
            'category' => ['Selected bill category is not supported.'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @param  array<string, mixed>  $category
     * @return array<string, mixed>
     */
    private function resolveBillPayBiller(array $payload, array $category): array
    {
        $categoryId = (string) ($category['id'] ?? '');
        $billers = $this->billPayBillerCatalog()[$categoryId] ?? [];
        $billerId = Str::lower(trim((string) ($payload['biller_id'] ?? '')));
        $billerName = Str::lower(trim((string) ($payload['biller'] ?? '')));

        foreach ($billers as $biller) {
            $candidateId = Str::lower(trim((string) ($biller['id'] ?? '')));
            $candidateCode = Str::lower(trim((string) ($biller['code'] ?? '')));
            $candidateName = Str::lower(trim((string) ($biller['name'] ?? '')));

            if ($billerId !== '' && ($billerId === $candidateId || $billerId === $candidateCode || $billerId === $candidateName)) {
                return $biller;
            }

            if ($billerName !== '' && ($billerName === $candidateName || $billerName === $candidateId || $billerName === $candidateCode)) {
                return $biller;
            }
        }

        throw ValidationException::withMessages([
            'biller' => ['Selected Bangladesh biller is not available in this category.'],
        ]);
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function buildBillPayQuote(User $user, array $payload, bool $assertBalance = false): array
    {
        $category = $this->resolveBillPayCategory((string) ($payload['category'] ?? ''));
        $biller = $this->resolveBillPayBiller($payload, $category);
        $payoutCurrency = 'BDT';
        $payoutAmount = round((float) ($payload['amount'] ?? 0), 2);
        $sourceCurrency = $this->walletFlow->resolveCurrency(
            $user,
            isset($payload['currency']) ? (string) $payload['currency'] : null,
        );
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $minAmount = round((float) ($biller['min_amount'] ?? 1), 2);
        $maxAmount = round((float) ($biller['max_amount'] ?? 50000), 2);

        if ($payoutAmount < $minAmount || $payoutAmount > $maxAmount) {
            throw ValidationException::withMessages([
                'amount' => [
                    "Bill amount must be between {$minAmount} and {$maxAmount} {$payoutCurrency}.",
                ],
            ]);
        }

        $feeBdt = round((float) ($biller['fee_bdt'] ?? 0), 2);
        $sourceAmount = round(
            $this->walletFlow->convertAmount($payoutAmount, $payoutCurrency, $sourceCurrency),
            2,
        );
        $sourceFee = round(
            $this->walletFlow->convertAmount($feeBdt, $payoutCurrency, $sourceCurrency),
            2,
        );
        $totalDebit = round($sourceAmount + $sourceFee, 2);
        $availableBalance = round($this->walletFlow->displayBalance($wallet, $sourceCurrency), 2);
        $canPay = $availableBalance + 0.00001 >= $totalDebit;

        if ($assertBalance && ! $canPay) {
            throw ValidationException::withMessages([
                'amount' => [
                    sprintf(
                        'Insufficient balance. You need %.2f %s to pay this bill. Available balance: %.2f %s.',
                        $totalDebit,
                        $sourceCurrency,
                        $availableBalance,
                        $sourceCurrency,
                    ),
                ],
            ]);
        }

        $fxRate = $sourceCurrency === $payoutCurrency
            ? 1.0
            : round($this->walletFlow->convertAmount(1, $sourceCurrency, $payoutCurrency), 4);
        $fxLabel = $sourceCurrency === $payoutCurrency
            ? 'Paid directly from your BDT wallet balance.'
            : sprintf('1 %s = %s %s', $sourceCurrency, number_format($fxRate, 2, '.', ''), $payoutCurrency);

        return [
            'wallet_model' => $wallet,
            'category' => $category,
            'biller' => $biller,
            'customer_reference' => [
                'label' => (string) ($biller['account_label'] ?? 'Customer Number'),
                'value' => trim((string) ($payload['account_number'] ?? '')),
                'placeholder' => (string) ($biller['account_placeholder'] ?? ''),
                'hint' => (string) ($biller['field_hint'] ?? ''),
            ],
            'source' => [
                'wallet' => [
                    'currency' => $sourceCurrency,
                    'available_balance' => $availableBalance,
                    'ledger_balance' => $availableBalance,
                    'display_balance' => $availableBalance,
                ],
                'country_code' => 'BD',
                'country_name' => 'Bangladesh',
                'payout_currency' => $payoutCurrency,
            ],
            'quote' => [
                'can_pay' => $canPay,
                'available_balance' => $availableBalance,
                'source_currency' => $sourceCurrency,
                'source_amount' => $sourceAmount,
                'source_fee' => $sourceFee,
                'total_debit' => $totalDebit,
                'payout_currency' => $payoutCurrency,
                'payout_amount' => $payoutAmount,
                'recipient_gets' => $payoutAmount,
                'service_fee_bdt' => $feeBdt,
                'fx_rate' => $fxRate,
                'fx_label' => $fxLabel,
                'settlement_eta' => (string) ($biller['settlement_eta'] ?? 'Processing within 30 minutes'),
                'channel' => 'manual_bangladesh_biller',
                'country_code' => 'BD',
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBillPayRecent(Transaction $tx): array
    {
        return $this->serializeBillPayRecordFromMeta($tx);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBillPayRecentRow(BillPayment $row): array
    {
        $tx = $row->transaction;
        if ($tx instanceof Transaction) {
            return $this->serializeBillPayRecord($row);
        }

        return [
            'bill_payment_id' => 'bill-'.$row->id,
            'trx' => $row->reference,
            'reference' => $row->reference,
            'category' => (string) $row->category,
            'biller' => (string) $row->biller_name,
            'biller_id' => (string) ($row->biller_id ?? ''),
            'account_number' => (string) $row->account_number,
            'customer_name' => (string) ($row->customer_name ?? ''),
            'billing_month' => (string) ($row->billing_month ?? ''),
            'amount' => round((float) $row->payout_amount, 2),
            'currency' => (string) $row->payout_currency,
            'wallet_amount' => round((float) $row->source_total_debit, 2),
            'wallet_currency' => (string) $row->source_currency,
            'created_at' => optional($row->created_at)?->toIso8601String(),
            'created_at_diff' => optional($row->created_at)?->diffForHumans(),
            'status' => strtoupper((string) $row->status),
            'status_text' => $this->humanizeTransactionStatus((string) $row->status),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBillPayRecord(BillPayment $row): array
    {
        $tx = $row->transaction;
        if (! $tx instanceof Transaction) {
            return $this->serializeBillPayRecentRow($row);
        }

        $payload = $this->serializeBillPayRecordFromMeta($tx);
        $payload['bill_payment_id'] = 'bill-'.$row->id;
        $payload['reference'] = $row->reference ?: $tx->tx_ref;
        $payload['trx'] = $row->reference ?: $tx->tx_ref;
        $payload['category'] = (string) ($row->category ?: ($payload['category'] ?? ''));
        $payload['biller'] = (string) ($row->biller_name ?: ($payload['biller'] ?? ''));
        $payload['biller_id'] = (string) ($row->biller_id ?: ($payload['biller_id'] ?? ''));
        $payload['account_number'] = (string) ($row->account_number ?: ($payload['account_number'] ?? ''));
        $payload['customer_name'] = (string) ($row->customer_name ?: ($payload['customer_name'] ?? ''));
        $payload['billing_month'] = (string) ($row->billing_month ?: ($payload['billing_month'] ?? ''));
        $payload['amount'] = round((float) $row->payout_amount, 2);
        $payload['bill_amount'] = round((float) $row->payout_amount, 2);
        $payload['bill_currency'] = (string) $row->payout_currency;
        $payload['wallet_debit_amount'] = round((float) $row->source_total_debit, 2);
        $payload['wallet_debit_currency'] = (string) $row->source_currency;
        $payload['fee'] = round((float) $row->source_fee, 2);
        $payload['net_amount'] = round((float) $row->payout_amount, 2);
        $payload['timeline'] = is_array($row->timeline) ? $row->timeline : ($payload['timeline'] ?? []);

        return $payload;
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeBillPayRecordFromMeta(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];

        return [
            'bill_payment_id' => 'bill-'.$tx->id,
            'trx' => $tx->tx_ref,
            'reference' => $tx->tx_ref,
            'category' => (string) ($meta['category'] ?? ''),
            'biller' => (string) ($meta['biller'] ?? ''),
            'biller_id' => (string) ($meta['biller_id'] ?? ''),
            'account_number' => (string) ($meta['account_number'] ?? ''),
            'customer_name' => (string) ($meta['customer_name'] ?? ''),
            'billing_month' => (string) ($meta['billing_month'] ?? ''),
            'amount' => round((float) ($meta['payout_amount'] ?? $tx->amount), 2),
            'currency' => (string) ($meta['payout_currency'] ?? 'BDT'),
            'wallet_amount' => round((float) ($meta['source_total_debit'] ?? $tx->net_amount), 2),
            'wallet_currency' => (string) ($meta['source_currency'] ?? $tx->currency),
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->diffForHumans(),
            'status' => strtoupper((string) $tx->status),
            'status_text' => $this->humanizeTransactionStatus((string) $tx->status),
        ];
    }

    private function humanizeTransactionStatus(string $status): string
    {
        $normalized = trim($status);
        if ($normalized === '') {
            return 'Processing';
        }

        return (string) Str::of(strtolower($normalized))
            ->replace('_', ' ')
            ->replace('-', ' ')
            ->title();
    }

    private function historyByType(Request $request, string $type, string $key): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:200'],
            'status' => ['nullable', 'string', 'max:40'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = $this->operationalQueryForType($request->user(), $type);
        if ($query !== null) {
            if (! empty($validated['status'])) {
                $query->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
            }
            if (! empty($validated['currency'])) {
                $query->where(function ($builder) use ($validated): void {
                    $currency = strtoupper((string) $validated['currency']);
                    $builder->whereRaw('UPPER(source_currency) = ?', [$currency])
                        ->orWhereRaw('UPPER(payout_currency) = ?', [$currency]);
                });
            }

            $rows = $query->paginate($limit);

            return response()->json([
                $key => collect($rows->items())
                    ->map(fn ($row) => $this->serializeOperationalHistoryRow($type, $row))
                    ->filter(fn ($row): bool => is_array($row))
                    ->values(),
                'pagination' => [
                    'current_page' => $rows->currentPage(),
                    'last_page' => $rows->lastPage(),
                    'total' => $rows->total(),
                    'per_page' => $rows->perPage(),
                ],
            ]);
        }

        $transactionQuery = $request->user()->transactions()
            ->where('type', $type)
            ->latest('id');
        if (! empty($validated['status'])) {
            $transactionQuery->whereRaw('UPPER(status) = ?', [strtoupper((string) $validated['status'])]);
        }
        if (! empty($validated['currency'])) {
            $transactionQuery->whereRaw('UPPER(currency) = ?', [strtoupper((string) $validated['currency'])]);
        }

        $rows = $transactionQuery->paginate($limit);

        return response()->json([
            $key => collect($rows->items())->map(fn (Transaction $tx) => $this->serializeTransaction($tx))->values(),
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'total' => $rows->total(),
                'per_page' => $rows->perPage(),
            ],
        ]);
    }

    private function operationalQueryForType(User $user, string $type)
    {
        $modelClass = match ($type) {
            'bill_pay' => BillPayment::class,
            default => null,
        };

        if ($modelClass === null) {
            return null;
        }

        return $modelClass::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->latest('id');
    }

    /**
     * @return array<string, mixed>|null
     */
    private function serializeOperationalHistoryRow(string $type, mixed $row): ?array
    {
        if ($type === 'bill_pay' && $row instanceof BillPayment) {
            return $this->serializeBillPaymentRecord($row);
        }

        $tx = $row->transaction ?? null;
        if (! $tx instanceof Transaction) {
            return null;
        }

        return $this->serializeTransaction($tx);
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeTransaction(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];
        $statusText = $this->humanizeTransactionStatus((string) $tx->status);
        $trxType = strtolower((string) $tx->direction) === 'debit' ? '-' : '+';
        $detailsParts = array_values(array_filter([
            isset($meta['category']) ? (string) Str::of((string) $meta['category'])->replace('_', ' ')->title() : null,
            isset($meta['biller']) ? (string) $meta['biller'] : null,
            isset($meta['account_number']) ? (string) $meta['account_number'] : null,
            data_get($meta, 'counterparty.name'),
            data_get($meta, 'counterparty.username') ? '@'.ltrim((string) data_get($meta, 'counterparty.username'), '@') : null,
            data_get($meta, 'counterparty.mobile'),
        ], static fn ($value): bool => is_string($value) && trim($value) !== ''));
        $details = implode(' | ', $detailsParts);
        $title = (string) Str::of((string) $tx->type)->replace('_', ' ')->replace('-', ' ')->title();
        $note = $meta['note'] ?? $tx->description;
        $sourceCurrency = (string) ($meta['source_currency'] ?? $tx->currency);
        $payoutCurrency = (string) ($meta['payout_currency'] ?? $tx->currency);
        $sourceAmount = round((float) ($meta['source_amount'] ?? $tx->amount), 2);
        $sourceFee = round((float) ($meta['source_fee'] ?? $tx->fee), 2);
        $sourceTotalDebit = round((float) ($meta['source_total_debit'] ?? $tx->net_amount), 2);
        $recipientGets = round((float) ($meta['recipient_gets'] ?? $meta['payout_amount'] ?? $tx->amount), 2);

        return [
            'id' => $tx->id,
            'reference' => $tx->tx_ref,
            'trx' => $tx->tx_ref,
            'trx_type' => $trxType,
            'direction' => $tx->direction,
            'amount' => (float) $tx->amount,
            'charge' => (float) $tx->fee,
            'fee' => (float) $tx->fee,
            'total_amount' => $sourceTotalDebit,
            'final_amount' => $recipientGets,
            'net_amount' => (float) $tx->net_amount,
            'currency' => (string) $tx->currency,
            'type' => $tx->type,
            'remark' => $tx->type,
            'status' => $tx->status,
            'status_text' => $statusText,
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->diffForHumans(),
            'posted_at' => optional($tx->created_at)?->toIso8601String(),
            'note' => $note,
            'details' => $details !== '' ? $details : $note,
            'counterparty' => $meta['counterparty'] ?? null,
            'bill_payment_id' => $tx->type === 'bill_pay' ? 'bill-'.$tx->id : null,
            'category' => $meta['category'] ?? null,
            'biller' => $meta['biller'] ?? null,
            'biller_id' => $meta['biller_id'] ?? null,
            'biller_code' => $meta['biller_code'] ?? null,
            'account_number' => $meta['account_number'] ?? null,
            'customer_name' => $meta['customer_name'] ?? null,
            'billing_month' => $meta['billing_month'] ?? null,
            'customer_reference_label' => $meta['customer_reference_label'] ?? null,
            'source_currency' => $sourceCurrency,
            'source_amount' => $sourceAmount,
            'source_fee' => $sourceFee,
            'source_total_debit' => $sourceTotalDebit,
            'payout_currency' => $payoutCurrency,
            'payout_amount' => round((float) ($meta['payout_amount'] ?? $tx->amount), 2),
            'recipient_gets' => $recipientGets,
            'fx_rate' => $meta['fx_rate'] ?? null,
            'fx_label' => $meta['fx_label'] ?? null,
            'settlement_eta' => $meta['settlement_eta'] ?? null,
            'timeline' => $meta['timeline'] ?? [],
            'other_data' => [
                'title' => $title,
                'subtitle' => $details !== '' ? $details : $statusText,
                'note' => $note,
                'message' => $meta['fx_label'] ?? null,
            ],
            'metadata' => $meta,
            'coupon' => [
                'coupon_code' => $meta['coupon_code'] ?? null,
                'coupon_discount' => $meta['coupon_discount'] ?? null,
                'original_amount' => $meta['original_amount'] ?? null,
            ],
            'offer' => [
                'offer_id' => $meta['offer_id'] ?? null,
                'offer_title' => $meta['offer_title'] ?? null,
                'offer_code' => $meta['offer_code'] ?? null,
                'offer_discount' => $meta['offer_discount'] ?? null,
                'original_amount' => $meta['original_amount'] ?? null,
            ],
        ];
    }
}
