<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\GiftCardOrder;
use App\Models\Transaction;
use App\Models\User;
use App\Services\PiiProtectionService;
use App\Services\ReloadlyGiftCardService;
use App\Services\WalletFlowService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

class GiftCardController extends Controller
{
    public function __construct(
        private readonly WalletFlowService $walletFlow,
        private readonly ReloadlyGiftCardService $reloadlyGiftCards,
        private readonly PiiProtectionService $pii,
    ) {}

    public function create(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'country_code' => ['nullable', 'string', 'size:2'],
            'search' => ['nullable', 'string', 'max:120'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:120'],
            'currency' => ['nullable', 'string', 'size:3'],
        ]);

        $this->assertProviderConfigured();

        $user = $request->user();
        $walletSummary = $this->walletFlow->summarizeWallets($user, (string) ($validated['currency'] ?? null));
        $countries = $this->reloadlyGiftCards->countries();
        $selectedCountry = $this->resolveSelectedCountry($countries, (string) ($validated['country_code'] ?? ''), $user);
        $products = $selectedCountry
            ? $this->reloadlyGiftCards->productsByCountry(
                (string) $selectedCountry['iso_name'],
                (string) ($validated['search'] ?? ''),
                (int) ($validated['limit'] ?? 48),
            )
            : [];

        return response()->json([
            'countries' => collect($countries)
                ->map(fn (array $country): array => $this->serializeCountry($country))
                ->values()
                ->all(),
            'selected_country' => $selectedCountry ? $this->serializeCountry($selectedCountry) : null,
            'gift_cards' => collect($products)
                ->map(fn (array $product): array => $this->serializeProduct($product))
                ->values()
                ->all(),
            'recent_purchases' => $this->recentPurchases($user),
            'source' => [
                'wallet' => $walletSummary['wallet'] ?? null,
                'wallets' => $walletSummary['wallets'] ?? [],
                'active_currency' => $walletSummary['active_currency'] ?? null,
                'supported_currencies' => $walletSummary['supported_currencies'] ?? [],
            ],
            'default_sender' => $this->senderDefaults($user),
        ]);
    }

    public function preview(Request $request): JsonResponse
    {
        $validated = $this->validateGiftPayload($request, false);
        $quote = $this->buildGiftQuote($request->user(), $validated, true);

        return response()->json([
            'preview' => $quote['quote'],
            'source' => [
                'wallet' => $this->walletFlow->summarizeWallets(
                    $request->user(),
                    (string) ($quote['quote']['source_currency'] ?? null),
                )['wallet'] ?? null,
            ],
        ]);
    }

    public function purchase(Request $request, string $id): JsonResponse
    {
        $validated = $this->validateGiftPayload($request, true);
        $productId = (int) $id;
        if ($productId <= 0) {
            throw ValidationException::withMessages([
                'product_id' => ['Invalid gift card product selected.'],
            ]);
        }

        if ((int) $validated['product_id'] !== $productId) {
            throw ValidationException::withMessages([
                'product_id' => ['Selected product does not match the purchase request.'],
            ]);
        }

        $user = $request->user();
        $this->assertPin($user, (string) $validated['pin']);

        $quote = $this->buildGiftQuote($user, $validated, true);
        $product = $quote['product'];
        $giftReference = $this->walletFlow->makeRef('GFT');

        try {
            $providerOrder = $this->reloadlyGiftCards->purchaseOrder(
                productId: (int) $product['product_id'],
                unitPrice: (float) $quote['quote']['provider_sender_unit_price'],
                quantity: (int) $quote['quote']['quantity'],
                senderName: (string) $quote['quote']['sender_name'],
                recipientName: (string) $quote['quote']['recipient_name'],
                recipientEmail: (string) ($quote['quote']['recipient_email'] ?? ''),
                recipientPhone: null,
                customIdentifier: $giftReference,
                options: [
                    'sender_email' => (string) ($quote['quote']['sender_email'] ?? ''),
                ],
            );
        } catch (\Throwable $exception) {
            throw ValidationException::withMessages([
                'gift_card' => [$exception->getMessage()],
            ]);
        }

        $providerStatus = strtoupper(trim((string) ($providerOrder['status'] ?? 'SUCCESSFUL')));
        $localStatus = $this->mapProviderStatus($providerStatus);
        if ($localStatus === 'failed') {
            throw ValidationException::withMessages([
                'gift_card' => ['Gift card purchase failed at the provider.'],
            ]);
        }

        $tx = $this->walletFlow->record(
            $user,
            $quote['wallet_model'],
            'gift_card',
            'debit',
            (float) $quote['quote']['source_amount'],
            (float) $quote['quote']['source_fee'],
            -(float) $quote['quote']['source_total_debit'],
            'Gift card issued',
            [
                'provider' => 'reloadly_giftcards',
                'provider_name' => 'Reloadly',
                'provider_status' => $providerStatus,
                'provider_transaction_id' => (string) ($providerOrder['transactionId'] ?? ''),
                'provider_custom_identifier' => $giftReference,
                'provider_response' => $providerOrder,
                'product_id' => (int) $product['product_id'],
                'product_name' => (string) $product['name'],
                'brand_id' => (int) ($product['brand_id'] ?? 0),
                'brand_name' => (string) ($product['brand_name'] ?? $product['name']),
                'category_name' => (string) ($product['category_name'] ?? 'Gift Card'),
                'country_code' => (string) ($product['country_code'] ?? ''),
                'country_name' => (string) ($product['country_name'] ?? ''),
                'logo_url' => $product['logo_url'] ?? null,
                'mode' => $quote['quote']['mode'],
                'quantity' => (int) $quote['quote']['quantity'],
                'sender_name' => $quote['quote']['sender_name'],
                'sender_email' => $quote['quote']['sender_email'],
                'recipient_name' => $quote['quote']['recipient_name'],
                'recipient_email' => $quote['quote']['recipient_email'],
                'recipient_amount' => (float) $quote['quote']['recipient_amount'],
                'recipient_total' => (float) $quote['quote']['recipient_total'],
                'recipient_currency' => (string) $quote['quote']['recipient_currency'],
                'source_currency' => (string) $quote['quote']['source_currency'],
                'source_amount' => (float) $quote['quote']['source_amount'],
                'source_fee' => (float) $quote['quote']['source_fee'],
                'source_total_debit' => (float) $quote['quote']['source_total_debit'],
                'provider_sender_currency' => (string) $quote['quote']['provider_sender_currency'],
                'provider_sender_unit_price' => (float) $quote['quote']['provider_sender_unit_price'],
                'provider_sender_total' => (float) $quote['quote']['provider_sender_total'],
                'provider_fee' => (float) $quote['quote']['provider_fee'],
                'redeem_instruction' => $quote['quote']['redeem_instruction'],
                'occasion' => $quote['quote']['occasion'],
                'note' => $quote['quote']['note'],
                'delivery_eta' => $quote['quote']['delivery_eta'],
                'timeline' => $this->giftTimeline($localStatus),
                'counterparty' => [
                    'type' => 'GIFT_CARD',
                    'name' => (string) ($quote['quote']['recipient_name'] ?: $quote['quote']['recipient_email']),
                    'email' => (string) ($quote['quote']['recipient_email'] ?? ''),
                ],
            ],
            $localStatus,
        );

        $order = GiftCardOrder::query()
            ->with('transaction')
            ->where('transaction_id', $tx->id)
            ->first();

        return response()->json([
            'gift_card' => $order instanceof GiftCardOrder
                ? $this->serializeGiftOrder($order)
                : $this->serializeGiftTransaction($tx),
            'transaction' => $this->serializeWalletTransaction($tx),
            'preview' => $quote['quote'],
            'new_balance' => $this->walletFlow->displayBalance($quote['wallet_model']->fresh(), (string) $quote['quote']['source_currency']),
        ]);
    }

    public function history(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'page' => ['nullable', 'integer', 'min:1'],
            'limit' => ['nullable', 'integer', 'min:1', 'max:100'],
            'status' => ['nullable', 'string', 'max:40'],
            'search' => ['nullable', 'string', 'max:120'],
        ]);

        $limit = (int) ($validated['limit'] ?? 20);
        $query = GiftCardOrder::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->latest('id');

        if (! empty($validated['status'])) {
            $query->whereRaw('LOWER(status) = ?', [strtolower((string) $validated['status'])]);
        }

        if (! empty($validated['search'])) {
            $term = strtolower(trim((string) $validated['search']));
            $recipientEmailHash = $this->pii->emailHash($term);
            $query->where(function ($builder) use ($term, $recipientEmailHash): void {
                $builder->whereRaw('LOWER(reference) LIKE ?', ["%{$term}%"])
                    ->orWhereRaw('LOWER(product_name) LIKE ?', ["%{$term}%"])
                    ->orWhereRaw('LOWER(brand_name) LIKE ?', ["%{$term}%"])
                    ->orWhereRaw('LOWER(recipient_email) LIKE ?', ["%{$term}%"])
                    ->orWhereHas('transaction', function ($transactionBuilder) use ($term): void {
                        $transactionBuilder
                            ->whereRaw('LOWER(tx_ref) LIKE ?', ["%{$term}%"])
                            ->orWhereRaw('LOWER(description) LIKE ?', ["%{$term}%"]);
                    });
                if ($recipientEmailHash !== null) {
                    $builder->orWhere('recipient_email_hash', $recipientEmailHash);
                }
            });
        }

        $rows = $query->paginate($limit);
        $items = collect($rows->items())
            ->map(fn (GiftCardOrder $order): array => $this->serializeGiftOrder($order))
            ->filter()
            ->values();

        return response()->json([
            'gift_cards' => $items,
            'summary' => [
                'count' => $rows->total(),
                'pending' => $items->filter(fn (array $item): bool => str_contains(strtolower((string) ($item['status'] ?? '')), 'pending'))->count(),
                'success' => $items->filter(fn (array $item): bool => strtolower((string) ($item['status'] ?? '')) === 'success')->count(),
                'total_debit' => round((float) $items->sum(fn (array $item): float => (float) ($item['source_total_debit'] ?? 0)), 2),
                'currency' => (string) ($items->first()['source_currency'] ?? $this->walletFlow->resolveCurrency($request->user())),
            ],
            'pagination' => [
                'current_page' => $rows->currentPage(),
                'last_page' => $rows->lastPage(),
                'per_page' => $rows->perPage(),
                'total' => $rows->total(),
            ],
        ]);
    }

    public function details(Request $request, string $id): JsonResponse
    {
        $order = GiftCardOrder::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)
                    ->orWhere('reference', urldecode($id))
                    ->orWhereHas('transaction', function ($transactionBuilder) use ($id): void {
                        $transactionBuilder->where('tx_ref', urldecode($id));
                    });
            })
            ->firstOrFail();
        $tx = $order->transaction;

        return response()->json([
            'gift_card' => $this->serializeGiftOrder($order),
        ]);
    }

    public function pdf(Request $request, string $id): JsonResponse
    {
        $order = GiftCardOrder::query()
            ->with('transaction')
            ->where('user_id', $request->user()->id)
            ->where(function ($builder) use ($id): void {
                $builder->where('id', $id)
                    ->orWhere('reference', urldecode($id))
                    ->orWhereHas('transaction', function ($transactionBuilder) use ($id): void {
                        $transactionBuilder->where('tx_ref', urldecode($id));
                    });
            })
            ->firstOrFail();
        $tx = $order->transaction;
        $reference = $order->reference ?: ($tx?->tx_ref ?? ('gift-'.$order->id));

        return response()->json([
            'receipt' => [
                'verification_hash' => hash('sha256', $reference.'|gift_card'),
                'generated_at' => now()->toIso8601String(),
                'url' => sprintf('nyzen://gift-receipt/%s', $reference),
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function buildGiftQuote(User $user, array $validated, bool $enforceBalance): array
    {
        $this->assertProviderConfigured();

        $countryCode = strtoupper(trim((string) ($validated['country_code'] ?? '')));
        $productId = (int) ($validated['product_id'] ?? 0);
        $product = $this->reloadlyGiftCards->productById($countryCode, $productId);
        if (! $product) {
            throw ValidationException::withMessages([
                'product_id' => ['Selected gift card product is unavailable.'],
            ]);
        }

        $mode = $this->normalizeMode((string) ($validated['mode'] ?? 'send_gift'));
        $senderDefaults = $this->senderDefaults($user);
        $senderName = trim((string) ($validated['sender_name'] ?? $senderDefaults['name'] ?? ''));
        $senderEmail = trim((string) ($validated['sender_email'] ?? $senderDefaults['email'] ?? ''));
        $recipientName = trim((string) ($validated['recipient_name'] ?? ''));
        $recipientEmail = trim((string) ($validated['recipient_email'] ?? ''));

        if ($mode === 'buy_for_myself') {
            $recipientName = $senderName !== '' ? $senderName : ($senderDefaults['name'] ?? 'Self');
            $recipientEmail = $senderEmail !== '' ? $senderEmail : ($senderDefaults['email'] ?? '');
        }

        if ($senderName === '' || $senderEmail === '') {
            throw ValidationException::withMessages([
                'sender' => ['Your profile must include a valid sender name and email to issue a gift card.'],
            ]);
        }

        if ($recipientName === '' || $recipientEmail === '') {
            throw ValidationException::withMessages([
                'recipient' => ['Recipient name and email are required for gift card delivery.'],
            ]);
        }

        $quantity = max(1, (int) ($validated['quantity'] ?? 1));
        $recipientAmount = round((float) ($validated['amount'] ?? 0), 2);
        if ($recipientAmount <= 0) {
            throw ValidationException::withMessages([
                'amount' => ['Enter a valid gift card amount.'],
            ]);
        }

        $this->assertRecipientAmountAllowed($product, $recipientAmount);
        $providerSenderUnitPrice = $this->resolveProviderSenderUnitPrice($product, $recipientAmount);
        $providerSenderCurrency = strtoupper(trim((string) ($product['sender_currency_code'] ?? 'USD'))) ?: 'USD';
        $recipientCurrency = strtoupper(trim((string) ($product['recipient_currency_code'] ?? $providerSenderCurrency))) ?: $providerSenderCurrency;
        $providerFee = round(
            (((float) ($product['sender_fee'] ?? 0)) * $quantity)
            + (($providerSenderUnitPrice * $quantity) * ((float) ($product['sender_fee_percentage'] ?? 0)) / 100),
            2,
        );
        $providerSenderTotal = round($providerSenderUnitPrice * $quantity, 2);
        $sourceCurrency = $this->walletFlow->resolveCurrency($user, (string) ($validated['currency'] ?? null));
        $wallet = $this->walletFlow->walletFor($user, $sourceCurrency);
        $walletBalanceBefore = $this->walletFlow->displayBalance($wallet, $sourceCurrency);
        $sourceAmount = $this->walletFlow->convertAmount($providerSenderTotal, $providerSenderCurrency, $sourceCurrency);
        $sourceFee = $this->walletFlow->convertAmount($providerFee, $providerSenderCurrency, $sourceCurrency);
        $sourceTotalDebit = round($sourceAmount + $sourceFee, 2);
        $walletBalanceAfter = round($walletBalanceBefore - $sourceTotalDebit, 2);

        if ($enforceBalance && $walletBalanceAfter < 0) {
            throw ValidationException::withMessages([
                'amount' => [sprintf(
                    'Insufficient balance. You need %.2f %s to issue this gift card, but only %.2f %s is available.',
                    $sourceTotalDebit,
                    $sourceCurrency,
                    $walletBalanceBefore,
                    $sourceCurrency,
                )],
            ]);
        }

        $walletToRecipientRate = $this->walletFlow->convertAmount(1, $sourceCurrency, $recipientCurrency);

        return [
            'wallet_model' => $wallet,
            'product' => $product,
            'quote' => [
                'product_id' => (int) $product['product_id'],
                'product_name' => (string) $product['name'],
                'brand_name' => (string) ($product['brand_name'] ?? $product['name']),
                'category_name' => (string) ($product['category_name'] ?? 'Gift Card'),
                'country_code' => (string) ($product['country_code'] ?? ''),
                'country_name' => (string) ($product['country_name'] ?? ''),
                'logo_url' => $product['logo_url'] ?? null,
                'mode' => $mode,
                'quantity' => $quantity,
                'sender_name' => $senderName,
                'sender_email' => $senderEmail,
                'recipient_name' => $recipientName,
                'recipient_email' => $recipientEmail,
                'recipient_amount' => $recipientAmount,
                'recipient_total' => round($recipientAmount * $quantity, 2),
                'recipient_currency' => $recipientCurrency,
                'source_currency' => $sourceCurrency,
                'source_amount' => round($sourceAmount, 2),
                'source_fee' => round($sourceFee, 2),
                'source_total_debit' => $sourceTotalDebit,
                'provider_sender_currency' => $providerSenderCurrency,
                'provider_sender_unit_price' => round($providerSenderUnitPrice, 2),
                'provider_sender_total' => $providerSenderTotal,
                'provider_fee' => round($providerFee, 2),
                'wallet_balance_before' => round($walletBalanceBefore, 2),
                'wallet_balance_after' => max(round($walletBalanceAfter, 2), 0),
                'fx_rate' => round($walletToRecipientRate, 4),
                'fx_label' => sprintf('1 %s = %.4f %s', $sourceCurrency, $walletToRecipientRate, $recipientCurrency),
                'occasion' => trim((string) ($validated['occasion'] ?? '')),
                'note' => trim((string) ($validated['note'] ?? '')),
                'redeem_instruction' => (string) data_get($product, 'redeem_instruction.concise', ''),
                'delivery_eta' => 'Typically within minutes after provider issuance',
                'denomination_type' => (string) ($product['denomination_type'] ?? 'RANGE'),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function validateGiftPayload(Request $request, bool $withPin): array
    {
        $rules = [
            'country_code' => ['required', 'string', 'size:2'],
            'product_id' => ['required', 'integer', 'min:1'],
            'mode' => ['required', 'string', 'max:40'],
            'sender_name' => ['nullable', 'string', 'max:120'],
            'sender_email' => ['nullable', 'email', 'max:190'],
            'recipient_name' => ['nullable', 'string', 'max:120'],
            'recipient_email' => ['nullable', 'email', 'max:190'],
            'occasion' => ['nullable', 'string', 'max:80'],
            'note' => ['nullable', 'string', 'max:500'],
            'amount' => ['required', 'numeric', 'min:0.01'],
            'quantity' => ['nullable', 'integer', 'min:1', 'max:10'],
            'currency' => ['nullable', 'string', 'size:3'],
        ];

        if ($withPin) {
            $rules['pin'] = ['required', 'string', 'min:4', 'max:12'];
        }

        return $request->validate($rules);
    }

    private function assertProviderConfigured(): void
    {
        if ($this->reloadlyGiftCards->isConfigured()) {
            return;
        }

        throw ValidationException::withMessages([
            'gift_card' => ['Reloadly gift card provider is not configured.'],
        ]);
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

    private function normalizeMode(string $mode): string
    {
        return str_contains(strtolower($mode), 'myself') ? 'buy_for_myself' : 'send_gift';
    }

    /**
     * @param  list<array<string, mixed>>  $countries
     * @return array<string, mixed>|null
     */
    private function resolveSelectedCountry(array $countries, string $requestedCountryCode, User $user): ?array
    {
        $requestedCountryCode = strtoupper(trim($requestedCountryCode));
        $userCountryCode = strtoupper(trim((string) ($user->country_code ?? '')));

        foreach ([$requestedCountryCode, $userCountryCode, 'US', 'GB', 'BD'] as $candidate) {
            if ($candidate === '') {
                continue;
            }

            $match = collect($countries)->first(
                fn (array $country): bool => strtoupper((string) ($country['iso_name'] ?? '')) === $candidate,
            );

            if ($match) {
                return $match;
            }
        }

        return $countries[0] ?? null;
    }

    /**
     * @return array{name:string,email:string}
     */
    private function senderDefaults(User $user): array
    {
        $fullName = trim(implode(' ', array_filter([
            trim((string) ($user->firstname ?? '')),
            trim((string) ($user->lastname ?? '')),
        ])));

        if ($fullName === '') {
            $fullName = trim((string) ($user->name ?? ''));
        }

        if ($fullName === '') {
            $fullName = trim((string) ($user->username ?? ''));
        }

        if ($fullName === '') {
            $fullName = 'NyZen User';
        }

        return [
            'name' => $fullName,
            'email' => trim((string) ($user->email ?? '')),
        ];
    }

    /**
     * @param  array<string, mixed>  $country
     * @return array<string, mixed>
     */
    private function serializeCountry(array $country): array
    {
        return [
            'id' => (string) ($country['iso_name'] ?? ''),
            'code' => (string) ($country['iso_name'] ?? ''),
            'name' => (string) ($country['name'] ?? ''),
            'currency_code' => (string) ($country['currency_code'] ?? ''),
            'currency_name' => (string) ($country['currency_name'] ?? ''),
            'flag_url' => $country['flag_url'] ?? null,
        ];
    }

    /**
     * @param  array<string, mixed>  $product
     * @return array<string, mixed>
     */
    private function serializeProduct(array $product): array
    {
        return [
            'product_id' => (int) ($product['product_id'] ?? 0),
            'name' => (string) ($product['name'] ?? 'Gift Card'),
            'brand_id' => (int) ($product['brand_id'] ?? 0),
            'brand_name' => (string) ($product['brand_name'] ?? $product['name'] ?? 'Gift Card'),
            'category_name' => (string) ($product['category_name'] ?? 'Gift Card'),
            'country_code' => (string) ($product['country_code'] ?? ''),
            'country_name' => (string) ($product['country_name'] ?? ''),
            'logo_url' => $product['logo_url'] ?? null,
            'sender_currency_code' => (string) ($product['sender_currency_code'] ?? ''),
            'recipient_currency_code' => (string) ($product['recipient_currency_code'] ?? ''),
            'denomination_type' => (string) ($product['denomination_type'] ?? 'RANGE'),
            'min_recipient_denomination' => $product['min_recipient_denomination'] ?? null,
            'max_recipient_denomination' => $product['max_recipient_denomination'] ?? null,
            'fixed_recipient_denominations' => array_values($product['fixed_recipient_denominations'] ?? []),
            'suggested_amounts' => array_values($product['suggested_amounts'] ?? []),
            'sender_fee' => round((float) ($product['sender_fee'] ?? 0), 2),
            'sender_fee_percentage' => round((float) ($product['sender_fee_percentage'] ?? 0), 4),
            'discount_percentage' => round((float) ($product['discount_percentage'] ?? 0), 4),
            'redeem_instruction' => [
                'concise' => (string) data_get($product, 'redeem_instruction.concise', ''),
                'verbose' => (string) data_get($product, 'redeem_instruction.verbose', ''),
            ],
        ];
    }

    private function assertRecipientAmountAllowed(array $product, float $recipientAmount): void
    {
        $denominationType = strtoupper((string) ($product['denomination_type'] ?? 'RANGE'));
        if ($denominationType === 'FIXED') {
            $allowed = collect($product['fixed_recipient_denominations'] ?? [])
                ->map(fn (mixed $value): float => round((float) $value, 2))
                ->filter(fn (float $value): bool => $value > 0)
                ->values();

            if ($allowed->isEmpty()) {
                throw ValidationException::withMessages([
                    'amount' => ['This gift card does not currently expose purchasable denominations.'],
                ]);
            }

            $matched = $allowed->contains(fn (float $value): bool => abs($value - $recipientAmount) < 0.01);
            if (! $matched) {
                throw ValidationException::withMessages([
                    'amount' => ['Select one of the available fixed gift card values.'],
                ]);
            }

            return;
        }

        $min = (float) ($product['min_recipient_denomination'] ?? 0);
        $max = (float) ($product['max_recipient_denomination'] ?? 0);
        if ($recipientAmount < $min || ($max > 0 && $recipientAmount > $max)) {
            throw ValidationException::withMessages([
                'amount' => [sprintf(
                    'Gift card amount must be between %.2f and %.2f %s.',
                    $min,
                    $max,
                    (string) ($product['recipient_currency_code'] ?? 'USD'),
                )],
            ]);
        }
    }

    private function resolveProviderSenderUnitPrice(array $product, float $recipientAmount): float
    {
        $denominationType = strtoupper((string) ($product['denomination_type'] ?? 'RANGE'));
        if ($denominationType === 'FIXED') {
            $map = is_array($product['fixed_recipient_to_sender_map'] ?? null)
                ? $product['fixed_recipient_to_sender_map']
                : [];
            $key = number_format($recipientAmount, 2, '.', '');
            if (isset($map[$key]) && is_numeric($map[$key])) {
                return round((float) $map[$key], 2);
            }

            $recipients = array_values($product['fixed_recipient_denominations'] ?? []);
            $senders = array_values($product['fixed_sender_denominations'] ?? []);
            foreach ($recipients as $index => $candidate) {
                if (abs(round((float) $candidate, 2) - $recipientAmount) < 0.01) {
                    if (isset($senders[$index]) && is_numeric($senders[$index])) {
                        return round((float) $senders[$index], 2);
                    }
                }
            }

            return round($recipientAmount, 2);
        }

        $exchangeRate = (float) ($product['exchange_rate'] ?? 1);
        if ($exchangeRate <= 0) {
            $exchangeRate = 1;
        }

        return round($recipientAmount * $exchangeRate, 2);
    }

    private function mapProviderStatus(string $providerStatus): string
    {
        return match (strtoupper(trim($providerStatus))) {
            'SUCCESSFUL', 'SUCCESS', 'COMPLETED' => 'success',
            'PENDING', 'PROCESSING', 'IN_PROGRESS' => 'pending',
            default => 'failed',
        };
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function giftTimeline(string $status): array
    {
        $normalized = strtolower(trim($status));

        if ($normalized === 'success') {
            return [
                [
                    'code' => 'submitted',
                    'label' => 'Submitted',
                    'description' => 'Your gift card order was submitted securely.',
                    'state' => 'done',
                ],
                [
                    'code' => 'issued',
                    'label' => 'Issued',
                    'description' => 'The digital gift card was issued successfully.',
                    'state' => 'done',
                ],
                [
                    'code' => 'delivered',
                    'label' => 'Delivered',
                    'description' => 'Delivery instructions were sent to the recipient email.',
                    'state' => 'done',
                ],
            ];
        }

        return [
            [
                'code' => 'submitted',
                'label' => 'Submitted',
                'description' => 'Your gift card order was submitted securely.',
                'state' => 'done',
            ],
            [
                'code' => 'issued',
                'label' => 'Issuing',
                'description' => 'The provider is preparing this digital gift card.',
                'state' => 'active',
            ],
            [
                'code' => 'delivered',
                'label' => 'Delivery',
                'description' => 'Delivery instructions will be sent after provider issuance.',
                'state' => 'todo',
            ],
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function recentPurchases(User $user): array
    {
        return GiftCardOrder::query()
            ->with('transaction')
            ->where('user_id', $user->id)
            ->latest('id')
            ->limit(6)
            ->get()
            ->map(fn (GiftCardOrder $order): array => $this->serializeGiftOrder($order))
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeGiftOrder(GiftCardOrder $order): array
    {
        $tx = $order->transaction;
        $orderMeta = is_array($order->meta) ? $order->meta : [];
        $txMeta = $tx instanceof Transaction && is_array($tx->meta) ? $tx->meta : [];
        $meta = array_replace($orderMeta, $txMeta);
        $status = strtolower(trim((string) ($order->status ?: ($tx?->status ?? 'success'))));
        $createdAt = $tx?->created_at ?? $order->created_at;
        $timeline = is_array($order->timeline)
            ? $order->timeline
            : (is_array($meta['timeline'] ?? null) ? $meta['timeline'] : $this->giftTimeline($status));

        return [
            'id' => (string) $order->id,
            'transaction_id' => (string) ($tx?->tx_ref ?? $order->reference),
            'reference' => (string) ($order->reference ?: ($tx?->tx_ref ?? '')),
            'product_id' => (int) ($order->product_id ?? ($meta['product_id'] ?? 0)),
            'product_name' => (string) ($order->product_name ?? ($meta['product_name'] ?? 'Gift Card')),
            'brand_name' => (string) ($order->brand_name ?? ($meta['brand_name'] ?? $order->product_name ?? 'Gift Card')),
            'category_name' => (string) ($order->category_name ?? ($meta['category_name'] ?? 'Gift Card')),
            'country_code' => (string) ($meta['country_code'] ?? ''),
            'country_name' => (string) ($meta['country_name'] ?? ''),
            'logo_url' => $meta['logo_url'] ?? null,
            'mode' => (string) ($meta['mode'] ?? 'send_gift'),
            'quantity' => max(1, (int) ($order->quantity ?? ($meta['quantity'] ?? 1))),
            'source_amount' => round((float) ($order->source_amount ?: ($meta['source_amount'] ?? ($tx?->amount ?? 0))), 2),
            'source_fee' => round((float) ($order->source_fee ?: ($meta['source_fee'] ?? ($tx?->fee ?? 0))), 2),
            'source_total_debit' => round((float) ($order->source_total_debit ?: ($meta['source_total_debit'] ?? abs((float) ($tx?->net_amount ?? 0)))), 2),
            'source_currency' => (string) ($order->source_currency ?: ($meta['source_currency'] ?? ($tx?->currency ?? 'USD'))),
            'recipient_amount' => round((float) ($meta['recipient_amount'] ?? 0), 2),
            'recipient_total' => round((float) ($order->recipient_total ?: ($meta['recipient_total'] ?? 0)), 2),
            'recipient_currency' => (string) ($order->recipient_currency ?: ($meta['recipient_currency'] ?? '')),
            'provider_sender_currency' => (string) ($meta['provider_sender_currency'] ?? ''),
            'provider_sender_unit_price' => round((float) ($meta['provider_sender_unit_price'] ?? 0), 2),
            'provider_sender_total' => round((float) ($meta['provider_sender_total'] ?? 0), 2),
            'provider_fee' => round((float) ($meta['provider_fee'] ?? 0), 2),
            'sender_name' => (string) ($meta['sender_name'] ?? ''),
            'sender_email' => (string) ($meta['sender_email'] ?? ''),
            'recipient_name' => (string) ($order->recipient_name ?? ($meta['recipient_name'] ?? '')),
            'recipient_email' => (string) ($order->recipient_email ?? ($meta['recipient_email'] ?? '')),
            'delivery' => 'Email',
            'channel' => 'Email',
            'occasion' => (string) ($meta['occasion'] ?? ''),
            'note' => (string) ($meta['note'] ?? ''),
            'redeem_instruction' => (string) ($meta['redeem_instruction'] ?? ''),
            'delivery_eta' => (string) ($meta['delivery_eta'] ?? ''),
            'provider_transaction_id' => (string) ($order->provider_reference ?? ($meta['provider_transaction_id'] ?? '')),
            'provider_status' => (string) ($meta['provider_status'] ?? strtoupper($status)),
            'status' => $status,
            'status_text' => $this->humanStatus($status),
            'created_at' => optional($createdAt)?->toIso8601String(),
            'created_at_diff' => optional($createdAt)?->diffForHumans(),
            'timeline' => $timeline,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeGiftTransaction(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];
        $status = strtolower((string) ($tx->status ?? 'success'));
        $timeline = is_array($meta['timeline'] ?? null) ? $meta['timeline'] : $this->giftTimeline($status);

        return [
            'id' => (string) $tx->id,
            'transaction_id' => (string) $tx->tx_ref,
            'reference' => (string) $tx->tx_ref,
            'product_id' => (int) ($meta['product_id'] ?? 0),
            'product_name' => (string) ($meta['product_name'] ?? 'Gift Card'),
            'brand_name' => (string) ($meta['brand_name'] ?? $meta['product_name'] ?? 'Gift Card'),
            'category_name' => (string) ($meta['category_name'] ?? 'Gift Card'),
            'country_code' => (string) ($meta['country_code'] ?? ''),
            'country_name' => (string) ($meta['country_name'] ?? ''),
            'logo_url' => $meta['logo_url'] ?? null,
            'mode' => (string) ($meta['mode'] ?? 'send_gift'),
            'quantity' => (int) ($meta['quantity'] ?? 1),
            'source_amount' => round((float) ($meta['source_amount'] ?? $tx->amount), 2),
            'source_fee' => round((float) ($meta['source_fee'] ?? $tx->fee), 2),
            'source_total_debit' => round((float) ($meta['source_total_debit'] ?? abs($tx->net_amount)), 2),
            'source_currency' => (string) ($meta['source_currency'] ?? $tx->currency),
            'recipient_amount' => round((float) ($meta['recipient_amount'] ?? 0), 2),
            'recipient_total' => round((float) ($meta['recipient_total'] ?? 0), 2),
            'recipient_currency' => (string) ($meta['recipient_currency'] ?? ''),
            'provider_sender_currency' => (string) ($meta['provider_sender_currency'] ?? ''),
            'provider_sender_unit_price' => round((float) ($meta['provider_sender_unit_price'] ?? 0), 2),
            'provider_sender_total' => round((float) ($meta['provider_sender_total'] ?? 0), 2),
            'provider_fee' => round((float) ($meta['provider_fee'] ?? 0), 2),
            'sender_name' => (string) ($meta['sender_name'] ?? ''),
            'sender_email' => (string) ($meta['sender_email'] ?? ''),
            'recipient_name' => (string) ($meta['recipient_name'] ?? ''),
            'recipient_email' => (string) ($meta['recipient_email'] ?? ''),
            'delivery' => 'Email',
            'channel' => 'Email',
            'occasion' => (string) ($meta['occasion'] ?? ''),
            'note' => (string) ($meta['note'] ?? ''),
            'redeem_instruction' => (string) ($meta['redeem_instruction'] ?? ''),
            'delivery_eta' => (string) ($meta['delivery_eta'] ?? ''),
            'provider_transaction_id' => (string) ($meta['provider_transaction_id'] ?? ''),
            'provider_status' => (string) ($meta['provider_status'] ?? ''),
            'status' => $status,
            'status_text' => $this->humanStatus($status),
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'created_at_diff' => optional($tx->created_at)?->diffForHumans(),
            'timeline' => $timeline,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeWalletTransaction(Transaction $tx): array
    {
        $meta = is_array($tx->meta) ? $tx->meta : [];

        return [
            'id' => $tx->id,
            'reference' => $tx->tx_ref,
            'direction' => $tx->direction,
            'amount' => (float) $tx->amount,
            'fee' => (float) $tx->fee,
            'net_amount' => (float) $tx->net_amount,
            'type' => $tx->type,
            'status' => $tx->status,
            'created_at' => optional($tx->created_at)?->toIso8601String(),
            'note' => $meta['note'] ?? $tx->description,
            'meta' => $meta,
        ];
    }

    private function humanStatus(string $status): string
    {
        return match (strtolower(trim($status))) {
            'pending' => 'Pending',
            'failed' => 'Failed',
            default => 'Issued',
        };
    }
}
