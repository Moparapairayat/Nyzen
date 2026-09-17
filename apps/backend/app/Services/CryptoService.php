<?php

namespace App\Services;

use App\Models\CryptoAddress;
use App\Models\CryptoBalance;
use App\Models\CryptoTransaction;
use App\Models\CryptoWallet;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use RuntimeException;

class CryptoService
{
    public function __construct(
        private readonly CircleDeveloperWalletService $circle,
        private readonly WalletFlowService $walletFlow,
        private readonly UserNotificationService $notifications,
    ) {}

    /**
     * @return list<array<string, mixed>>
     */
    public function assetCatalog(?string $fiatCurrency = 'USD'): array
    {
        $currency = strtoupper((string) ($fiatCurrency ?: 'USD'));

        return collect($this->assetMap())
            ->map(fn (array $asset, string $symbol): array => $this->serializeAssetCatalogItem($symbol, $asset, $currency))
            ->values()
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    public function overview(User $user, ?string $fiatCurrency = null): array
    {
        $currency = $this->walletFlow->resolveCurrency($user, $fiatCurrency);
        $wallet = $this->ensureWallet($user);
        $this->syncCircleBalances($wallet);
        $balances = $this->balancesForWallet($wallet);
        $catalog = $this->assetCatalog($currency);
        $catalogBySymbol = collect($catalog)->keyBy('symbol');

        $holdings = collect($balances)
            ->map(function (CryptoBalance $balance) use ($currency, $catalogBySymbol): array {
                $symbol = strtoupper((string) $balance->asset_symbol);
                $catalogRow = $catalogBySymbol->get($symbol) ?? [];
                $fiatValue = round((float) ($catalogRow['price_fiat'] ?? 0) * (float) $balance->available, 2);

                return array_merge($catalogRow, [
                    'balance' => round((float) $balance->available, 8),
                    'locked' => round((float) $balance->locked, 8),
                    'value_fiat' => $fiatValue,
                    'value_formatted' => $this->formatFiat($fiatValue, $currency),
                    'average_buy_price_usd' => $balance->average_buy_price_usd !== null ? round((float) $balance->average_buy_price_usd, 8) : null,
                ]);
            })
            ->sortByDesc('value_fiat')
            ->values();

        $portfolioValue = round((float) $holdings->sum('value_fiat'), 2);
        $changeWeighted = $portfolioValue > 0
            ? round((float) $holdings->sum(fn (array $item): float => ((float) ($item['value_fiat'] ?? 0)) * ((float) ($item['change_24h_pct'] ?? 0))) / max($portfolioValue, 1), 2)
            : 0.0;
        $recent = $this->history($user, null, 6)['transactions'];

        return [
            'provider' => $this->activeProvider(),
            'mode' => $this->cryptoEnvironment(),
            'custody_model' => (string) config('crypto.custody_model', 'developer_controlled'),
            'provider_configured' => $this->activeProvider() === 'circle',
            'fiat_currency' => $currency,
            'summary' => [
                'portfolio_value' => $portfolioValue,
                'portfolio_value_formatted' => $this->formatFiat($portfolioValue, $currency),
                'change_24h_pct' => $changeWeighted,
                'change_24h_label' => $this->formatPercent($changeWeighted),
                'asset_count' => $holdings->filter(fn (array $item): bool => (float) ($item['balance'] ?? 0) > 0)->count(),
            ],
            'holdings' => $holdings->all(),
            'market_groups' => $this->marketGroups($catalog),
            'recent_transactions' => $recent,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function assetDetail(User $user, string $symbol, ?string $fiatCurrency = null): array
    {
        $currency = $this->walletFlow->resolveCurrency($user, $fiatCurrency);
        $asset = $this->assetDefinition($symbol);
        $wallet = $this->ensureWallet($user);
        $this->syncCircleBalances($wallet);
        $balance = $this->balanceRecord($wallet, $symbol);
        $catalogRow = $this->serializeAssetCatalogItem($symbol, $asset, $currency);
        $recentTransactions = CryptoTransaction::query()
            ->where('user_id', $user->id)
            ->where('asset_symbol', strtoupper($symbol))
            ->latest('id')
            ->limit(10)
            ->get()
            ->map(fn (CryptoTransaction $transaction): array => $this->serializeTransaction($transaction, $currency))
            ->values()
            ->all();

        return [
            'asset' => array_merge($catalogRow, [
                'balance' => round((float) $balance->available, 8),
                'locked' => round((float) $balance->locked, 8),
                'value_fiat' => round((float) $catalogRow['price_fiat'] * (float) $balance->available, 2),
                'value_formatted' => $this->formatFiat((float) $catalogRow['price_fiat'] * (float) $balance->available, $currency),
                'networks' => $asset['networks'],
                'minimum_buy_fiat' => (float) ($asset['minimum_buy_fiat'] ?? 0),
                'minimum_sell_asset' => (float) ($asset['minimum_sell_asset'] ?? 0),
                'minimum_send_asset' => (float) ($asset['minimum_send_asset'] ?? 0),
            ]),
            'transactions' => $recentTransactions,
            'fiat_currency' => $currency,
            'provider' => $this->activeProvider(),
            'custody_model' => (string) config('crypto.custody_model', 'developer_controlled'),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function receiveAddress(User $user, string $symbol, ?string $network = null): array
    {
        if ($this->usingCircle() && $this->circleNetworkConfig($symbol, $network) !== null) {
            return $this->circleReceiveAddress($user, $symbol, (array) $this->circleNetworkConfig($symbol, $network));
        }

        $asset = $this->assetDefinition($symbol);
        $networkConfig = $this->networkDefinition($symbol, $network);
        $wallet = $this->ensureWallet($user);
        $address = CryptoAddress::query()->firstOrCreate(
            [
                'crypto_wallet_id' => $wallet->id,
                'asset_symbol' => strtoupper($symbol),
                'network' => $networkConfig['code'],
            ],
            [
                'address' => $this->generateAddress($wallet, strtoupper($symbol), $networkConfig),
                'memo' => null,
                'provider_address_id' => 'addr_'.Str::lower(Str::random(20)),
                'is_primary' => true,
                'meta' => [
                    'provider' => 'internal',
                    'mode' => config('crypto.mode', 'sandbox'),
                ],
            ],
        );

        return [
            'asset' => strtoupper($symbol),
            'asset_name' => (string) ($asset['name'] ?? strtoupper($symbol)),
            'network' => $networkConfig['code'],
            'network_label' => $networkConfig['label'],
            'address' => $address->address,
            'memo' => $address->memo,
            'warning' => sprintf('Only send %s on the %s network to this address.', strtoupper($symbol), $networkConfig['label']),
            'qr_payload' => $address->address,
            'provider' => 'internal',
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function history(User $user, ?string $filter = null, int $limit = 100): array
    {
        $currency = $this->walletFlow->resolveCurrency($user);
        $query = CryptoTransaction::query()
            ->where('user_id', $user->id)
            ->latest('id')
            ->limit($limit);

        if ($filter) {
            $query->where('type', strtolower($filter));
        }

        $transactions = $query->get()
            ->map(fn (CryptoTransaction $transaction): array => $this->serializeTransaction($transaction, $currency))
            ->values()
            ->all();

        return [
            'provider' => $this->activeProvider(),
            'fiat_currency' => $currency,
            'transactions' => $transactions,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function buyQuote(User $user, string $symbol, float $fiatAmount, ?string $fiatCurrency = null, string $method = 'wallet'): array
    {
        $currency = $this->walletFlow->resolveCurrency($user, $fiatCurrency);
        $asset = $this->assetDefinition($symbol);
        if ($method !== 'wallet') {
            throw ValidationException::withMessages([
                'method' => ['Only wallet balance buy is enabled right now.'],
            ]);
        }

        $minimum = (float) ($asset['minimum_buy_fiat'] ?? 0);
        if ($fiatAmount < $minimum) {
            throw ValidationException::withMessages([
                'amount' => [sprintf('Minimum buy amount is %s.', $this->formatFiat($minimum, $currency))],
            ]);
        }

        $priceFiat = $this->assetPriceFiat($symbol, $currency);
        $feeFiat = round($fiatAmount * ((float) config('crypto.buy_fee_percent', 1.5) / 100), 2);
        $totalDebit = round($fiatAmount + $feeFiat, 2);
        $cryptoAmount = round($fiatAmount / max($priceFiat, 0.00000001), 8);
        $wallet = $this->walletFlow->walletFor($user, $currency);
        $availableWalletBalance = round($this->walletFlow->displayBalance($wallet, $currency), 2);

        return [
            'asset' => strtoupper($symbol),
            'asset_name' => (string) ($asset['name'] ?? strtoupper($symbol)),
            'fiat_currency' => $currency,
            'payment_method' => 'wallet',
            'wallet_available_balance' => $availableWalletBalance,
            'wallet_available_balance_formatted' => $this->formatFiat($availableWalletBalance, $currency),
            'fiat_amount' => round($fiatAmount, 2),
            'fiat_amount_formatted' => $this->formatFiat($fiatAmount, $currency),
            'price_fiat' => $priceFiat,
            'price_fiat_formatted' => $this->formatFiat($priceFiat, $currency),
            'crypto_amount' => $cryptoAmount,
            'crypto_amount_formatted' => $this->formatCrypto($cryptoAmount, strtoupper($symbol)),
            'fee_fiat' => $feeFiat,
            'fee_fiat_formatted' => $this->formatFiat($feeFiat, $currency),
            'total_debit_fiat' => $totalDebit,
            'total_debit_fiat_formatted' => $this->formatFiat($totalDebit, $currency),
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function buy(User $user, array $payload): array
    {
        $symbol = strtoupper((string) ($payload['asset'] ?? ''));
        $fiatAmount = round((float) ($payload['fiat_amount'] ?? 0), 2);
        $currency = $this->walletFlow->resolveCurrency($user, isset($payload['fiat_currency']) ? (string) $payload['fiat_currency'] : null);
        $method = strtolower((string) ($payload['payment_method'] ?? 'wallet'));
        $pin = (string) ($payload['pin'] ?? '');

        $this->assertPin($user, $pin);
        $quote = $this->buyQuote($user, $symbol, $fiatAmount, $currency, $method);
        $wallet = $this->walletFlow->walletFor($user, $currency);
        $cryptoWallet = $this->ensureWallet($user);
        $reference = $this->walletFlow->makeRef('CRB');

        $transaction = DB::transaction(function () use ($user, $wallet, $cryptoWallet, $symbol, $quote, $reference): CryptoTransaction {
            $walletTx = $this->walletFlow->record(
                $user,
                $wallet,
                'crypto_buy_funding',
                'debit',
                (float) $quote['fiat_amount'],
                (float) $quote['fee_fiat'],
                -(float) $quote['total_debit_fiat'],
                'Buy '.$symbol,
                [
                    'asset' => $symbol,
                    'crypto_amount' => (float) $quote['crypto_amount'],
                    'payment_method' => 'wallet',
                    'category' => 'crypto',
                    'provider' => 'internal',
                ],
            );

            $balance = $this->balanceRecord($cryptoWallet, $symbol, true);
            $currentAvailable = round((float) $balance->available, 8);
            $currentUsdCost = $currentAvailable * (float) ($balance->average_buy_price_usd ?? 0);
            $newAvailable = round($currentAvailable + (float) $quote['crypto_amount'], 8);
            $purchaseCostUsd = $this->walletFlow->convertAmount((float) $quote['fiat_amount'], (string) $quote['fiat_currency'], 'USD');
            $newAverageUsd = $newAvailable > 0
                ? round(($currentUsdCost + $purchaseCostUsd) / $newAvailable, 8)
                : null;

            $balance->update([
                'available' => $newAvailable,
                'average_buy_price_usd' => $newAverageUsd,
            ]);

            return CryptoTransaction::query()->create([
                'user_id' => $user->id,
                'crypto_wallet_id' => $cryptoWallet->id,
                'reference' => $reference,
                'type' => 'buy',
                'direction' => 'credit',
                'asset_symbol' => $symbol,
                'network' => null,
                'crypto_amount' => (float) $quote['crypto_amount'],
                'crypto_fee' => 0,
                'fiat_amount' => (float) $quote['fiat_amount'],
                'fiat_fee' => (float) $quote['fee_fiat'],
                'fiat_currency' => (string) $quote['fiat_currency'],
                'status' => 'completed',
                'provider' => 'internal',
                'provider_reference' => $walletTx->tx_ref,
                'tx_hash' => null,
                'description' => 'Bought '.$symbol,
                'meta' => [
                    'payment_method' => 'wallet',
                    'wallet_transaction_reference' => $walletTx->tx_ref,
                    'price_fiat' => (float) $quote['price_fiat'],
                ],
                'processed_at' => now(),
            ]);
        });

        $this->notify($user, 'Crypto purchased', sprintf('You bought %s for %s.', $quote['crypto_amount_formatted'], $quote['fiat_amount_formatted']), [
            'category' => 'transactions',
            'type' => 'crypto_buy',
            'reference' => $reference,
            'asset' => $symbol,
            'status' => 'completed',
        ]);

        return [
            'quote' => $quote,
            'transaction' => $this->serializeTransaction($transaction, $currency),
            'holding' => $this->assetDetail($user->fresh(), $symbol, $currency)['asset'],
            'wallet' => [
                'currency' => $currency,
                'new_balance' => round($this->walletFlow->displayBalance($wallet->fresh(), $currency), 2),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function sellQuote(User $user, string $symbol, float $cryptoAmount, string $destination = 'wallet', ?string $fiatCurrency = null): array
    {
        $currency = $this->walletFlow->resolveCurrency($user, $fiatCurrency);
        $asset = $this->assetDefinition($symbol);
        if ($destination !== 'wallet') {
            throw ValidationException::withMessages([
                'destination' => ['Only wallet settlement is enabled right now.'],
            ]);
        }

        $minimum = (float) ($asset['minimum_sell_asset'] ?? 0);
        if ($cryptoAmount < $minimum) {
            throw ValidationException::withMessages([
                'amount' => [sprintf('Minimum sell amount is %s.', $this->formatCrypto($minimum, strtoupper($symbol)))],
            ]);
        }

        $wallet = $this->ensureWallet($user);
        $balance = $this->balanceRecord($wallet, $symbol);
        $available = round((float) $balance->available, 8);
        if ($available < $cryptoAmount) {
            throw ValidationException::withMessages([
                'amount' => ['Insufficient crypto balance for this sale.'],
            ]);
        }

        $priceFiat = $this->assetPriceFiat($symbol, $currency);
        $grossFiat = round($cryptoAmount * $priceFiat, 2);
        $feeFiat = round($grossFiat * ((float) config('crypto.sell_fee_percent', 1.0) / 100), 2);
        $netFiat = round($grossFiat - $feeFiat, 2);

        return [
            'asset' => strtoupper($symbol),
            'asset_name' => (string) ($asset['name'] ?? strtoupper($symbol)),
            'fiat_currency' => $currency,
            'destination' => 'wallet',
            'crypto_amount' => round($cryptoAmount, 8),
            'crypto_amount_formatted' => $this->formatCrypto($cryptoAmount, strtoupper($symbol)),
            'available_crypto_balance' => $available,
            'available_crypto_balance_formatted' => $this->formatCrypto($available, strtoupper($symbol)),
            'price_fiat' => $priceFiat,
            'price_fiat_formatted' => $this->formatFiat($priceFiat, $currency),
            'gross_fiat' => $grossFiat,
            'gross_fiat_formatted' => $this->formatFiat($grossFiat, $currency),
            'fee_fiat' => $feeFiat,
            'fee_fiat_formatted' => $this->formatFiat($feeFiat, $currency),
            'net_fiat' => $netFiat,
            'net_fiat_formatted' => $this->formatFiat($netFiat, $currency),
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function sell(User $user, array $payload): array
    {
        $symbol = strtoupper((string) ($payload['asset'] ?? ''));
        $cryptoAmount = round((float) ($payload['crypto_amount'] ?? 0), 8);
        $currency = $this->walletFlow->resolveCurrency($user, isset($payload['fiat_currency']) ? (string) $payload['fiat_currency'] : null);
        $destination = strtolower((string) ($payload['destination'] ?? 'wallet'));
        $pin = (string) ($payload['pin'] ?? '');

        $this->assertPin($user, $pin);
        $quote = $this->sellQuote($user, $symbol, $cryptoAmount, $destination, $currency);
        $wallet = $this->walletFlow->walletFor($user, $currency);
        $cryptoWallet = $this->ensureWallet($user);
        $reference = $this->walletFlow->makeRef('CRS');

        $transaction = DB::transaction(function () use ($user, $wallet, $cryptoWallet, $symbol, $quote, $reference): CryptoTransaction {
            $balance = $this->balanceRecord($cryptoWallet, $symbol, true);
            $balance->update([
                'available' => round((float) $balance->available - (float) $quote['crypto_amount'], 8),
            ]);

            $walletTx = $this->walletFlow->record(
                $user,
                $wallet,
                'crypto_sell_settlement',
                'credit',
                (float) $quote['net_fiat'],
                (float) $quote['fee_fiat'],
                (float) $quote['net_fiat'],
                'Sell '.$symbol,
                [
                    'asset' => $symbol,
                    'crypto_amount' => (float) $quote['crypto_amount'],
                    'gross_fiat' => (float) $quote['gross_fiat'],
                    'destination' => 'wallet',
                    'category' => 'crypto',
                    'provider' => 'internal',
                ],
            );

            return CryptoTransaction::query()->create([
                'user_id' => $user->id,
                'crypto_wallet_id' => $cryptoWallet->id,
                'reference' => $reference,
                'type' => 'sell',
                'direction' => 'debit',
                'asset_symbol' => $symbol,
                'network' => null,
                'crypto_amount' => (float) $quote['crypto_amount'],
                'crypto_fee' => 0,
                'fiat_amount' => (float) $quote['gross_fiat'],
                'fiat_fee' => (float) $quote['fee_fiat'],
                'fiat_currency' => (string) $quote['fiat_currency'],
                'status' => 'completed',
                'provider' => 'internal',
                'provider_reference' => $walletTx->tx_ref,
                'tx_hash' => null,
                'description' => 'Sold '.$symbol,
                'meta' => [
                    'wallet_transaction_reference' => $walletTx->tx_ref,
                    'destination' => 'wallet',
                    'price_fiat' => (float) $quote['price_fiat'],
                ],
                'processed_at' => now(),
            ]);
        });

        $this->notify($user, 'Crypto sold', sprintf('You sold %s and received %s in your wallet.', $quote['crypto_amount_formatted'], $quote['net_fiat_formatted']), [
            'category' => 'transactions',
            'type' => 'crypto_sell',
            'reference' => $reference,
            'asset' => $symbol,
            'status' => 'completed',
        ]);

        return [
            'quote' => $quote,
            'transaction' => $this->serializeTransaction($transaction, $currency),
            'holding' => $this->assetDetail($user->fresh(), $symbol, $currency)['asset'],
            'wallet' => [
                'currency' => $currency,
                'new_balance' => round($this->walletFlow->displayBalance($wallet->fresh(), $currency), 2),
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function sendQuote(User $user, string $symbol, string $network, float $cryptoAmount, string $address, ?string $fiatCurrency = null): array
    {
        if ($this->usingCircle() && $this->circleNetworkConfig($symbol, $network) !== null) {
            return $this->circleSendQuote($user, $symbol, $network, $cryptoAmount, $address, $fiatCurrency);
        }

        $currency = $this->walletFlow->resolveCurrency($user, $fiatCurrency);
        $asset = $this->assetDefinition($symbol);
        $networkConfig = $this->networkDefinition($symbol, $network);
        $minimum = (float) ($asset['minimum_send_asset'] ?? 0);

        if ($cryptoAmount < $minimum) {
            throw ValidationException::withMessages([
                'amount' => [sprintf('Minimum send amount is %s.', $this->formatCrypto($minimum, strtoupper($symbol)))],
            ]);
        }

        if (strlen(trim($address)) < 12) {
            throw ValidationException::withMessages([
                'address' => ['Enter a valid destination wallet address.'],
            ]);
        }

        $wallet = $this->ensureWallet($user);
        $balance = $this->balanceRecord($wallet, $symbol);
        $available = round((float) $balance->available, 8);
        $priceFiat = $this->assetPriceFiat($symbol, $currency);
        $feeFiat = round((float) ($networkConfig['send_fee_usd'] ?? 0), 2);
        $feeFiat = round($this->walletFlow->convertAmount($feeFiat, 'USD', $currency), 2);
        $feeCrypto = round($feeFiat / max($priceFiat, 0.00000001), 8);
        $totalCrypto = round($cryptoAmount + $feeCrypto, 8);

        if ($available < $totalCrypto) {
            throw ValidationException::withMessages([
                'amount' => ['Insufficient crypto balance to cover this transfer and network fee.'],
            ]);
        }

        return [
            'asset' => strtoupper($symbol),
            'asset_name' => (string) ($asset['name'] ?? strtoupper($symbol)),
            'network' => $networkConfig['code'],
            'network_label' => $networkConfig['label'],
            'destination_address' => trim($address),
            'fiat_currency' => $currency,
            'crypto_amount' => round($cryptoAmount, 8),
            'crypto_amount_formatted' => $this->formatCrypto($cryptoAmount, strtoupper($symbol)),
            'network_fee_crypto' => $feeCrypto,
            'network_fee_crypto_formatted' => $this->formatCrypto($feeCrypto, strtoupper($symbol)),
            'network_fee_fiat' => $feeFiat,
            'network_fee_fiat_formatted' => $this->formatFiat($feeFiat, $currency),
            'total_debit_crypto' => $totalCrypto,
            'total_debit_crypto_formatted' => $this->formatCrypto($totalCrypto, strtoupper($symbol)),
            'equivalent_fiat' => round($cryptoAmount * $priceFiat, 2),
            'equivalent_fiat_formatted' => $this->formatFiat($cryptoAmount * $priceFiat, $currency),
            'available_crypto_balance' => $available,
            'available_crypto_balance_formatted' => $this->formatCrypto($available, strtoupper($symbol)),
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    public function send(User $user, array $payload): array
    {
        $symbol = strtoupper((string) ($payload['asset'] ?? ''));
        $network = strtoupper((string) ($payload['network'] ?? ''));
        $cryptoAmount = round((float) ($payload['crypto_amount'] ?? 0), 8);
        $currency = $this->walletFlow->resolveCurrency($user, isset($payload['fiat_currency']) ? (string) $payload['fiat_currency'] : null);
        $address = trim((string) ($payload['address'] ?? ''));
        $note = trim((string) ($payload['note'] ?? ''));
        $pin = (string) ($payload['pin'] ?? '');

        if ($this->usingCircle() && $this->circleNetworkConfig($symbol, $network) !== null) {
            return $this->circleSend($user, $payload);
        }

        $this->assertPin($user, $pin);
        $quote = $this->sendQuote($user, $symbol, $network, $cryptoAmount, $address, $currency);
        $cryptoWallet = $this->ensureWallet($user);
        $reference = $this->walletFlow->makeRef('CRT');

        $transaction = DB::transaction(function () use ($cryptoWallet, $symbol, $quote, $reference, $user, $note): CryptoTransaction {
            $balance = $this->balanceRecord($cryptoWallet, $symbol, true);
            $balance->update([
                'available' => round((float) $balance->available - (float) $quote['total_debit_crypto'], 8),
            ]);

            return CryptoTransaction::query()->create([
                'user_id' => $user->id,
                'crypto_wallet_id' => $cryptoWallet->id,
                'reference' => $reference,
                'type' => 'send',
                'direction' => 'debit',
                'asset_symbol' => $symbol,
                'network' => (string) $quote['network'],
                'crypto_amount' => (float) $quote['crypto_amount'],
                'crypto_fee' => (float) $quote['network_fee_crypto'],
                'fiat_amount' => (float) $quote['equivalent_fiat'],
                'fiat_fee' => (float) $quote['network_fee_fiat'],
                'fiat_currency' => (string) $quote['fiat_currency'],
                'status' => 'completed',
                'provider' => 'internal',
                'provider_reference' => 'send_'.Str::lower(Str::random(18)),
                'tx_hash' => $this->generateHash($reference, (string) $quote['destination_address']),
                'destination_address' => (string) $quote['destination_address'],
                'description' => $note !== '' ? $note : 'Sent '.$symbol,
                'meta' => [
                    'note' => $note !== '' ? $note : null,
                    'network_label' => (string) $quote['network_label'],
                ],
                'processed_at' => now(),
            ]);
        });

        $this->notify($user, 'Crypto sent', sprintf('You sent %s to %s.', $quote['crypto_amount_formatted'], $this->shortAddress((string) $quote['destination_address'])), [
            'category' => 'transactions',
            'type' => 'crypto_send',
            'reference' => $reference,
            'asset' => $symbol,
            'status' => 'completed',
        ]);

        return [
            'quote' => $quote,
            'transaction' => $this->serializeTransaction($transaction, $currency),
            'holding' => $this->assetDetail($user->fresh(), $symbol, $currency)['asset'],
        ];
    }

    private function ensureWallet(User $user): CryptoWallet
    {
        $wallet = CryptoWallet::query()->firstOrCreate(
            ['user_id' => $user->id],
            [
                'provider' => $this->activeProvider(),
                'provider_wallet_id' => 'cw_'.Str::lower(Str::random(20)),
                'status' => 'active',
                'meta' => [
                    'mode' => $this->cryptoEnvironment(),
                    'custody_model' => config('crypto.custody_model', 'developer_controlled'),
                ],
            ],
        );

        $meta = is_array($wallet->meta) ? $wallet->meta : [];
        $expectedMeta = array_merge($meta, [
            'mode' => $this->cryptoEnvironment(),
            'custody_model' => config('crypto.custody_model', 'developer_controlled'),
        ]);

        $dirty = false;

        if ((string) $wallet->provider !== $this->activeProvider()) {
            $wallet->provider = $this->activeProvider();
            $dirty = true;
        }

        if ($wallet->meta !== $expectedMeta) {
            $wallet->meta = $expectedMeta;
            $dirty = true;
        }

        if ($dirty) {
            $wallet->save();
        }

        return $wallet;
    }

    private function balanceRecord(CryptoWallet $wallet, string $symbol, bool $lock = false): CryptoBalance
    {
        $query = CryptoBalance::query()
            ->where('crypto_wallet_id', $wallet->id)
            ->where('asset_symbol', strtoupper($symbol));

        if ($lock) {
            $query->lockForUpdate();
        }

        $balance = $query->first();
        if ($balance instanceof CryptoBalance) {
            return $balance;
        }

        return CryptoBalance::query()->create([
            'crypto_wallet_id' => $wallet->id,
            'asset_symbol' => strtoupper($symbol),
            'available' => 0,
            'locked' => 0,
        ]);
    }

    /**
     * @return list<CryptoBalance>
     */
    private function balancesForWallet(CryptoWallet $wallet): array
    {
        $existing = CryptoBalance::query()
            ->where('crypto_wallet_id', $wallet->id)
            ->get()
            ->keyBy(fn (CryptoBalance $balance): string => strtoupper((string) $balance->asset_symbol));

        return collect(array_keys($this->assetMap()))
            ->map(function (string $symbol) use ($wallet, $existing): CryptoBalance {
                $row = $existing->get($symbol);

                return $row instanceof CryptoBalance ? $row : $this->balanceRecord($wallet, $symbol);
            })
            ->all();
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    private function assetMap(): array
    {
        $assets = config('crypto.assets', []);
        if (! is_array($assets)) {
            return [];
        }

        if (! $this->usingCircle()) {
            return $assets;
        }

        return collect($assets)
            ->map(function ($asset) {
                if (! is_array($asset)) {
                    return null;
                }

                $networks = collect($asset['networks'] ?? [])
                    ->filter(function ($network): bool {
                        if (! is_array($network)) {
                            return false;
                        }

                        $circle = $network['circle'] ?? null;
                        if (! is_array($circle)) {
                            return false;
                        }

                        $environment = $this->cryptoEnvironment();

                        return trim((string) ($environment === 'live'
                            ? ($circle['blockchain_live'] ?? '')
                            : ($circle['blockchain_sandbox'] ?? ''))) !== '';
                    })
                    ->values()
                    ->all();

                if ($networks === []) {
                    return null;
                }

                $asset['networks'] = $networks;

                return $asset;
            })
            ->filter(fn ($asset): bool => is_array($asset))
            ->all();
    }

    /**
     * @return array<string, mixed>
     */
    private function assetDefinition(string $symbol): array
    {
        $symbol = strtoupper(trim($symbol));
        $asset = $this->assetMap()[$symbol] ?? null;
        if (! $asset || ! is_array($asset)) {
            throw ValidationException::withMessages([
                'asset' => ['Selected crypto asset is not supported.'],
            ]);
        }

        return $asset;
    }

    /**
     * @return array<string, mixed>
     */
    private function networkDefinition(string $symbol, ?string $network = null): array
    {
        $asset = $this->assetDefinition($symbol);
        $networks = collect($asset['networks'] ?? [])
            ->filter(fn ($item): bool => is_array($item) && ! empty($item['code']))
            ->values();
        if ($networks->isEmpty()) {
            throw ValidationException::withMessages([
                'network' => ['No supported network found for this asset.'],
            ]);
        }

        $requested = strtoupper(trim((string) ($network ?? '')));
        $matched = $requested !== ''
            ? $networks->first(fn (array $item): bool => strtoupper((string) $item['code']) === $requested)
            : $networks->first();

        if (! $matched) {
            throw ValidationException::withMessages([
                'network' => ['Selected network is not supported for this asset.'],
            ]);
        }

        return [
            'code' => strtoupper((string) ($matched['code'] ?? '')),
            'label' => (string) ($matched['label'] ?? $matched['code'] ?? ''),
            'send_fee_usd' => (float) ($matched['send_fee_usd'] ?? 0),
            'address_prefix' => (string) ($matched['address_prefix'] ?? '0x'),
            'circle' => is_array($matched['circle'] ?? null) ? $matched['circle'] : null,
        ];
    }

    private function assetPriceFiat(string $symbol, string $fiatCurrency): float
    {
        $priceUsd = (float) ($this->assetDefinition($symbol)['price_usd'] ?? 0);

        return round($this->walletFlow->convertAmount($priceUsd, 'USD', strtoupper($fiatCurrency)), 2);
    }

    private function activeProvider(): string
    {
        $configuredProvider = strtolower((string) config('crypto.provider', 'circle'));

        if ($configuredProvider === 'circle' && $this->circle->isConfigured()) {
            return 'circle';
        }

        return 'internal';
    }

    private function cryptoEnvironment(): string
    {
        return strtolower((string) config('crypto.mode', 'sandbox'));
    }

    private function usingCircle(): bool
    {
        return $this->activeProvider() === 'circle'
            && strtolower((string) config('crypto.custody_model', 'developer_controlled')) === 'developer_controlled';
    }

    /**
     * @return array<string, mixed>|null
     */
    private function circleNetworkConfig(string $symbol, ?string $network = null): ?array
    {
        $networkConfig = $this->networkDefinition($symbol, $network);
        $circle = $networkConfig['circle'] ?? null;
        if (! is_array($circle)) {
            return null;
        }

        $environment = $this->cryptoEnvironment();
        $blockchain = (string) ($environment === 'live'
            ? ($circle['blockchain_live'] ?? '')
            : ($circle['blockchain_sandbox'] ?? ''));
        if ($blockchain === '') {
            return null;
        }

        return array_merge($networkConfig, [
            'circle_blockchain' => strtoupper($blockchain),
            'circle_token_address' => $environment === 'live'
                ? ($circle['token_address_live'] ?? null)
                : ($circle['token_address_sandbox'] ?? null),
            'circle_is_native' => (bool) ($circle['is_native'] ?? false),
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function circleReceiveAddress(User $user, string $symbol, array $networkConfig): array
    {
        $asset = $this->assetDefinition($symbol);
        $wallet = $this->ensureWallet($user);
        $address = $this->ensureCircleAddress($wallet, strtoupper($symbol), $networkConfig);
        $this->syncCircleBalances($wallet);

        return [
            'asset' => strtoupper($symbol),
            'asset_name' => (string) ($asset['name'] ?? strtoupper($symbol)),
            'network' => $networkConfig['code'],
            'network_label' => $networkConfig['label'],
            'address' => $address->address,
            'memo' => $address->memo,
            'warning' => sprintf(
                'Only send %s on the %s network to this Circle developer-controlled wallet address.',
                strtoupper($symbol),
                $networkConfig['label'],
            ),
            'qr_payload' => $address->address,
            'provider' => 'circle',
        ];
    }

    private function ensureCircleAddress(CryptoWallet $wallet, string $symbol, array $networkConfig): CryptoAddress
    {
        $addresses = CryptoAddress::query()
            ->where('crypto_wallet_id', $wallet->id)
            ->where('network', (string) $networkConfig['code'])
            ->get();

        $existingAssetAddress = $addresses->first(
            fn (CryptoAddress $address): bool => strtoupper((string) $address->asset_symbol) === strtoupper($symbol),
        );

        $assetAddress = $existingAssetAddress instanceof CryptoAddress
            && ($existingAssetAddress->meta['provider'] ?? null) === 'circle'
            && ! empty($existingAssetAddress->meta['circle_wallet_id'])
                ? $existingAssetAddress
                : null;

        if ($assetAddress instanceof CryptoAddress) {
            return $assetAddress;
        }

        $networkAddress = $addresses->first(function (CryptoAddress $address): bool {
            return ($address->meta['provider'] ?? null) === 'circle'
                && ! empty($address->meta['circle_wallet_id']);
        });

        if ($networkAddress instanceof CryptoAddress) {
            $payload = [
                'crypto_wallet_id' => $wallet->id,
                'asset_symbol' => strtoupper($symbol),
                'network' => (string) $networkConfig['code'],
                'address' => $networkAddress->address,
                'memo' => $networkAddress->memo,
                'provider_address_id' => $networkAddress->provider_address_id,
                'is_primary' => true,
                'meta' => array_merge($networkAddress->meta ?? [], [
                    'provider' => 'circle',
                    'circle_wallet_id' => $networkAddress->provider_address_id,
                ]),
            ];

            if ($existingAssetAddress instanceof CryptoAddress) {
                $existingAssetAddress->update($payload);

                return $existingAssetAddress->fresh();
            }

            return CryptoAddress::query()->create($payload);
        }

        $response = $this->circle->createWallet(
            (string) $networkConfig['circle_blockchain'],
            sprintf('nyzen:%d:%s:%s', $wallet->user_id, strtolower((string) $networkConfig['code']), strtolower($symbol)),
            sprintf('NyZen %s %s', $networkConfig['label'], $symbol),
        );

        $walletData = data_get($response, 'data.wallets.0')
            ?? data_get($response, 'data.0')
            ?? data_get($response, 'data.wallet')
            ?? [];

        $circleWalletId = (string) data_get($walletData, 'id', '');
        $address = (string) data_get($walletData, 'address', '');
        if ($circleWalletId === '' || $address === '') {
            throw new RuntimeException('Circle wallet creation did not return a wallet ID and address.');
        }

        $payload = [
            'crypto_wallet_id' => $wallet->id,
            'asset_symbol' => strtoupper($symbol),
            'network' => (string) $networkConfig['code'],
            'address' => $address,
            'memo' => data_get($walletData, 'addressTag'),
            'provider_address_id' => $circleWalletId,
            'is_primary' => true,
            'meta' => [
                'provider' => 'circle',
                'circle_wallet_id' => $circleWalletId,
                'circle_blockchain' => (string) $networkConfig['circle_blockchain'],
            ],
        ];

        if ($existingAssetAddress instanceof CryptoAddress) {
            $existingAssetAddress->update($payload);

            return $existingAssetAddress->fresh();
        }

        return CryptoAddress::query()->create($payload);
    }

    private function syncCircleBalances(CryptoWallet $wallet): void
    {
        if (! $this->usingCircle()) {
            return;
        }

        $addresses = CryptoAddress::query()
            ->where('crypto_wallet_id', $wallet->id)
            ->get()
            ->filter(fn (CryptoAddress $address): bool => ($address->meta['provider'] ?? null) === 'circle' && ! empty($address->provider_address_id))
            ->values();

        if ($addresses->isEmpty()) {
            return;
        }

        $totals = [];
        foreach ($addresses->groupBy(fn (CryptoAddress $address): string => (string) $address->provider_address_id) as $walletId => $group) {
            $balances = $this->circle->getWalletBalances((string) $walletId);

            /** @var CryptoAddress $address */
            foreach ($group as $address) {
                $networkConfig = $this->circleNetworkConfig((string) $address->asset_symbol, (string) $address->network);
                if ($networkConfig === null) {
                    continue;
                }

                $amount = $this->extractCircleBalanceAmount($balances, (string) $address->asset_symbol, $networkConfig);
                $symbol = strtoupper((string) $address->asset_symbol);
                $totals[$symbol] = round((float) ($totals[$symbol] ?? 0) + $amount, 8);
            }
        }

        foreach ($addresses->pluck('asset_symbol')->map(fn ($symbol): string => strtoupper((string) $symbol))->unique() as $symbol) {
            $this->balanceRecord($wallet, $symbol, true)->update([
                'available' => round((float) ($totals[$symbol] ?? 0), 8),
            ]);
        }
    }

    /**
     * @param  list<array<string, mixed>>  $balances
     */
    private function extractCircleBalanceAmount(array $balances, string $symbol, array $networkConfig): float
    {
        $expectedTokenAddress = strtolower((string) ($networkConfig['circle_token_address'] ?? ''));
        $expectedBlockchain = strtoupper((string) ($networkConfig['circle_blockchain'] ?? ''));
        $symbol = strtoupper($symbol);

        foreach ($balances as $balance) {
            $rawBlockchain = strtoupper((string) (data_get($balance, 'blockchain')
                ?? data_get($balance, 'token.blockchain')
                ?? data_get($balance, 'token.chain')
                ?? ''));
            if ($expectedBlockchain !== '' && $rawBlockchain !== '' && $rawBlockchain !== $expectedBlockchain) {
                continue;
            }

            $tokenAddress = strtolower((string) (data_get($balance, 'token.tokenAddress')
                ?? data_get($balance, 'tokenAddress')
                ?? ''));
            $tokenSymbol = strtoupper((string) (data_get($balance, 'token.symbol')
                ?? data_get($balance, 'symbol')
                ?? ''));

            if (! empty($networkConfig['circle_is_native'])) {
                if ($tokenSymbol !== '' && $tokenSymbol !== $symbol) {
                    continue;
                }
            } else {
                if ($expectedTokenAddress !== '' && $tokenAddress !== '' && $tokenAddress !== $expectedTokenAddress) {
                    continue;
                }

                if ($expectedTokenAddress === '' && $tokenSymbol !== $symbol) {
                    continue;
                }
            }

            $amount = data_get($balance, 'amount')
                ?? data_get($balance, 'totalBalance')
                ?? data_get($balance, 'availableAmount')
                ?? 0;

            return round((float) $amount, 8);
        }

        return 0.0;
    }

    /**
     * @return array<string, mixed>
     */
    private function circleSendQuote(User $user, string $symbol, string $network, float $cryptoAmount, string $address, ?string $fiatCurrency = null): array
    {
        $currency = $this->walletFlow->resolveCurrency($user, $fiatCurrency);
        $asset = $this->assetDefinition($symbol);
        $networkConfig = (array) $this->circleNetworkConfig($symbol, $network);
        $minimum = (float) ($asset['minimum_send_asset'] ?? 0);

        if ($cryptoAmount < $minimum) {
            throw ValidationException::withMessages([
                'amount' => [sprintf('Minimum send amount is %s.', $this->formatCrypto($minimum, strtoupper($symbol)))],
            ]);
        }

        if (strlen(trim($address)) < 12) {
            throw ValidationException::withMessages([
                'address' => ['Enter a valid destination wallet address.'],
            ]);
        }

        $wallet = $this->ensureWallet($user);
        $sourceAddress = $this->ensureCircleAddress($wallet, strtoupper($symbol), $networkConfig);
        $this->syncCircleBalances($wallet);

        $balance = $this->balanceRecord($wallet, $symbol);
        $available = round((float) $balance->available, 8);
        $priceFiat = $this->assetPriceFiat($symbol, $currency);
        $feeFiat = round($this->walletFlow->convertAmount((float) $networkConfig['send_fee_usd'], 'USD', $currency), 2);
        $feeCrypto = round($feeFiat / max($priceFiat, 0.00000001), 8);
        $totalCrypto = round($cryptoAmount + $feeCrypto, 8);

        if ($available < $totalCrypto) {
            throw ValidationException::withMessages([
                'amount' => ['Insufficient crypto balance to cover this Circle transfer and network fee.'],
            ]);
        }

        return [
            'asset' => strtoupper($symbol),
            'asset_name' => (string) ($asset['name'] ?? strtoupper($symbol)),
            'network' => $networkConfig['code'],
            'network_label' => $networkConfig['label'],
            'destination_address' => trim($address),
            'fiat_currency' => $currency,
            'crypto_amount' => round($cryptoAmount, 8),
            'crypto_amount_formatted' => $this->formatCrypto($cryptoAmount, strtoupper($symbol)),
            'network_fee_crypto' => $feeCrypto,
            'network_fee_crypto_formatted' => $this->formatCrypto($feeCrypto, strtoupper($symbol)),
            'network_fee_fiat' => $feeFiat,
            'network_fee_fiat_formatted' => $this->formatFiat($feeFiat, $currency),
            'total_debit_crypto' => $totalCrypto,
            'total_debit_crypto_formatted' => $this->formatCrypto($totalCrypto, strtoupper($symbol)),
            'equivalent_fiat' => round($cryptoAmount * $priceFiat, 2),
            'equivalent_fiat_formatted' => $this->formatFiat($cryptoAmount * $priceFiat, $currency),
            'available_crypto_balance' => $available,
            'available_crypto_balance_formatted' => $this->formatCrypto($available, strtoupper($symbol)),
            'provider' => 'circle',
            'source_address' => $sourceAddress->address,
            'source_wallet_id' => $sourceAddress->provider_address_id,
            'circle_blockchain' => $networkConfig['circle_blockchain'],
            'circle_token_address' => $networkConfig['circle_token_address'],
        ];
    }

    /**
     * @param  array<string, mixed>  $payload
     * @return array<string, mixed>
     */
    private function circleSend(User $user, array $payload): array
    {
        $symbol = strtoupper((string) ($payload['asset'] ?? ''));
        $network = strtoupper((string) ($payload['network'] ?? ''));
        $cryptoAmount = round((float) ($payload['crypto_amount'] ?? 0), 8);
        $currency = $this->walletFlow->resolveCurrency($user, isset($payload['fiat_currency']) ? (string) $payload['fiat_currency'] : null);
        $address = trim((string) ($payload['address'] ?? ''));
        $note = trim((string) ($payload['note'] ?? ''));
        $pin = (string) ($payload['pin'] ?? '');

        $this->assertPin($user, $pin);
        $quote = $this->circleSendQuote($user, $symbol, $network, $cryptoAmount, $address, $currency);
        $cryptoWallet = $this->ensureWallet($user);
        $reference = $this->walletFlow->makeRef('CRT');

        $circleTransfer = $this->circle->createTransfer([
            'wallet_id' => $quote['source_wallet_id'],
            'destination_address' => $quote['destination_address'],
            'amount' => number_format((float) $quote['crypto_amount'], 8, '.', ''),
            'blockchain' => $quote['circle_blockchain'],
            'token_address' => $quote['circle_token_address'],
            'reference' => $reference,
        ]);

        $transferData = data_get($circleTransfer, 'data') ?? [];
        $providerReference = (string) (data_get($transferData, 'id')
            ?? data_get($transferData, 'transaction.id')
            ?? data_get($transferData, 'transfer.id')
            ?? '');
        $txHash = (string) (data_get($transferData, 'txHash')
            ?? data_get($transferData, 'transaction.txHash')
            ?? '');
        $status = strtolower((string) (data_get($transferData, 'state')
            ?? data_get($transferData, 'transaction.state')
            ?? 'pending'));

        $normalizedStatus = in_array($status, ['complete', 'completed', 'confirmed'], true) ? 'completed' : 'pending';

        $transaction = DB::transaction(function () use ($cryptoWallet, $symbol, $quote, $reference, $user, $note, $providerReference, $txHash, $normalizedStatus, $circleTransfer): CryptoTransaction {
            $balance = $this->balanceRecord($cryptoWallet, $symbol, true);
            $balance->update([
                'available' => round((float) $balance->available - (float) $quote['total_debit_crypto'], 8),
            ]);

            return CryptoTransaction::query()->create([
                'user_id' => $user->id,
                'crypto_wallet_id' => $cryptoWallet->id,
                'reference' => $reference,
                'type' => 'send',
                'direction' => 'debit',
                'asset_symbol' => $symbol,
                'network' => (string) $quote['network'],
                'crypto_amount' => (float) $quote['crypto_amount'],
                'crypto_fee' => (float) $quote['network_fee_crypto'],
                'fiat_amount' => (float) $quote['equivalent_fiat'],
                'fiat_fee' => (float) $quote['network_fee_fiat'],
                'fiat_currency' => (string) $quote['fiat_currency'],
                'status' => $normalizedStatus,
                'provider' => 'circle',
                'provider_reference' => $providerReference !== '' ? $providerReference : null,
                'tx_hash' => $txHash !== '' ? $txHash : null,
                'source_address' => (string) ($quote['source_address'] ?? ''),
                'destination_address' => (string) $quote['destination_address'],
                'description' => $note !== '' ? $note : 'Sent '.$symbol,
                'meta' => [
                    'note' => $note !== '' ? $note : null,
                    'network_label' => (string) $quote['network_label'],
                    'provider_payload' => $circleTransfer['data'] ?? [],
                ],
                'processed_at' => $normalizedStatus === 'completed' ? now() : null,
            ]);
        });

        $this->notify($user, 'Crypto sent', sprintf('You sent %s to %s.', $quote['crypto_amount_formatted'], $this->shortAddress((string) $quote['destination_address'])), [
            'category' => 'transactions',
            'type' => 'crypto_send',
            'reference' => $reference,
            'asset' => $symbol,
            'status' => $normalizedStatus,
        ]);

        return [
            'quote' => $quote,
            'transaction' => $this->serializeTransaction($transaction, $currency),
            'holding' => $this->assetDetail($user->fresh(), $symbol, $currency)['asset'],
        ];
    }

    /**
     * @param  array<string, mixed>  $asset
     * @return array<string, mixed>
     */
    private function serializeAssetCatalogItem(string $symbol, array $asset, string $fiatCurrency): array
    {
        $priceFiat = $this->assetPriceFiat($symbol, $fiatCurrency);
        $change = round((float) ($asset['change_24h_pct'] ?? 0), 2);
        $networks = collect($asset['networks'] ?? [])
            ->map(fn (array $network): array => [
                'code' => strtoupper((string) ($network['code'] ?? '')),
                'label' => (string) ($network['label'] ?? $network['code'] ?? ''),
            ])
            ->filter(fn (array $network): bool => $network['code'] !== '')
            ->values()
            ->all();

        return [
            'symbol' => strtoupper($symbol),
            'name' => (string) ($asset['name'] ?? strtoupper($symbol)),
            'icon' => (string) ($asset['icon'] ?? 'wallet-outline'),
            'price_fiat' => $priceFiat,
            'price_fiat_formatted' => $this->formatFiat($priceFiat, $fiatCurrency),
            'change_24h_pct' => $change,
            'change_24h_label' => $this->formatPercent($change),
            'market_cap_label' => (string) ($asset['market_cap_label'] ?? '-'),
            'networks' => $networks,
        ];
    }

    /**
     * @param  list<array<string, mixed>>  $catalog
     * @return array<string, list<array<string, mixed>>>
     */
    private function marketGroups(array $catalog): array
    {
        $collection = collect($catalog);

        return [
            'Trending' => $collection->take(4)->values()->all(),
            'Stable' => $collection->filter(fn (array $item): bool => in_array((string) ($item['symbol'] ?? ''), ['USDC'], true))->values()->all(),
            'Top Movers' => $collection->sortByDesc(fn (array $item): float => abs((float) ($item['change_24h_pct'] ?? 0)))->take(4)->values()->all(),
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function serializeTransaction(CryptoTransaction $transaction, string $fiatCurrency): array
    {
        return [
            'id' => $transaction->id,
            'reference' => $transaction->reference,
            'type' => ucfirst((string) $transaction->type),
            'type_key' => (string) $transaction->type,
            'direction' => (string) $transaction->direction,
            'asset' => strtoupper((string) $transaction->asset_symbol),
            'network' => $transaction->network,
            'status' => ucfirst((string) $transaction->status),
            'status_key' => (string) $transaction->status,
            'crypto_amount' => round((float) $transaction->crypto_amount, 8),
            'crypto_amount_formatted' => $this->formatCrypto((float) $transaction->crypto_amount, (string) $transaction->asset_symbol),
            'crypto_fee' => round((float) $transaction->crypto_fee, 8),
            'crypto_fee_formatted' => $this->formatCrypto((float) $transaction->crypto_fee, (string) $transaction->asset_symbol),
            'fiat_amount' => round((float) $transaction->fiat_amount, 2),
            'fiat_amount_formatted' => $this->formatFiat((float) $transaction->fiat_amount, (string) $transaction->fiat_currency),
            'fiat_fee' => round((float) $transaction->fiat_fee, 2),
            'fiat_fee_formatted' => $this->formatFiat((float) $transaction->fiat_fee, (string) $transaction->fiat_currency),
            'destination_address' => $transaction->destination_address,
            'source_address' => $transaction->source_address,
            'tx_hash' => $transaction->tx_hash,
            'description' => $transaction->description,
            'created_at' => optional($transaction->created_at)?->toIso8601String(),
            'created_at_label' => optional($transaction->created_at)?->toDateTimeString(),
            'processed_at' => optional($transaction->processed_at)?->toIso8601String(),
            'processed_at_label' => optional($transaction->processed_at)?->toDateTimeString(),
            'provider_reference' => $transaction->provider_reference,
            'meta' => $transaction->meta ?? [],
        ];
    }

    private function generateAddress(CryptoWallet $wallet, string $symbol, array $networkConfig): string
    {
        $prefix = (string) ($networkConfig['address_prefix'] ?? '0x');
        $seed = hash('sha256', $wallet->id.'|'.$symbol.'|'.$networkConfig['code']);

        return match ($prefix) {
            'bc1q' => 'bc1q'.substr(preg_replace('/[^a-z0-9]/', '', strtolower($seed)) ?: strtolower($seed), 0, 38),
            'T' => 'T'.substr(strtoupper($seed), 0, 33),
            default => '0x'.substr($seed, 0, 40),
        };
    }

    private function generateHash(string $reference, string $address): string
    {
        return '0x'.substr(hash('sha256', $reference.'|'.$address.'|'.microtime(true)), 0, 64);
    }

    private function assertPin(User $user, string $pin): void
    {
        if (! $user->transaction_pin) {
            throw ValidationException::withMessages([
                'pin' => ['Set your transaction PIN before using crypto transfers.'],
            ]);
        }

        if ($pin === '' || ! Hash::check($pin, $user->transaction_pin)) {
            throw ValidationException::withMessages([
                'pin' => ['Invalid transaction pin.'],
            ]);
        }
    }

    /**
     * @param  array<string, mixed>  $meta
     */
    private function notify(User $user, string $title, string $message, array $meta = []): void
    {
        $this->notifications->notify(
            $user,
            $title,
            $message,
            $meta,
            [
                'category' => 'transactions',
                'type' => (string) ($meta['type'] ?? 'crypto'),
                'email_subject' => $title,
            ],
        );
    }

    private function formatFiat(float $amount, string $currency): string
    {
        return number_format($amount, 2, '.', '').' '.strtoupper($currency);
    }

    private function formatCrypto(float $amount, string $symbol): string
    {
        return rtrim(rtrim(number_format($amount, 8, '.', ''), '0'), '.').' '.strtoupper($symbol);
    }

    private function formatPercent(float $value): string
    {
        $formatted = number_format(abs($value), 1, '.', '');

        return ($value >= 0 ? '+' : '-').$formatted.'%';
    }

    private function shortAddress(string $address): string
    {
        $address = trim($address);
        if (strlen($address) <= 14) {
            return $address;
        }

        return substr($address, 0, 6).'...'.substr($address, -4);
    }
}
