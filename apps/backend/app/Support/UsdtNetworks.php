<?php

namespace App\Support;

/**
 * The networks stablecoins (USDT, USDC) can be received and sent on. Each one is a chain ZiiroPay
 * makes addresses on, with the name customers know it by, the coins ZiiroPay supports on it, and
 * the shape of a real address there (money sent to anything else is lost). Which networks are
 * offered is USDT_NETWORKS and which coins USDT_COINS; TRON stays first, as the one most people use.
 */
final class UsdtNetworks
{
    public const DEFAULT = 'TRC20';

    /** The coins, by the code ZiiroPay uses for them. */
    public const COINS = ['USDT' => 'Tether', 'USDC' => 'USD Coin'];

    private const EVM = '/^0x[0-9a-fA-F]{40}$/';

    /**
     * The family groups networks that share one kind of address (every EVM network can share one
     * 0x address; BNB Smart Chain is listed on its own, as ZiiroPay gives it its own address).
     * The coins are those ZiiroPay lists for the chain (GetAvailCoins).
     *
     * @var array<string, array{chain: string, name: string, label: string, standard: string, family: string, pattern: string, coins: list<string>, explorer: string|null}>
     */
    private const ALL = [
        'TRC20' => ['chain' => 'tron', 'name' => 'TRON', 'label' => 'TRON (TRC20)', 'standard' => 'TRC20', 'family' => 'tron', 'pattern' => '/^T[1-9A-HJ-NP-Za-km-z]{33}$/', 'coins' => ['USDT'], 'explorer' => 'https://tronscan.org/#/transaction/'],
        'BEP20' => ['chain' => 'bsc', 'name' => 'BNB Smart Chain', 'label' => 'BNB Smart Chain (BEP20)', 'standard' => 'BEP20', 'family' => 'bsc', 'pattern' => self::EVM, 'coins' => ['USDT', 'USDC'], 'explorer' => 'https://bscscan.com/tx/'],
        'SOL' => ['chain' => 'solana', 'name' => 'Solana', 'label' => 'Solana (SPL)', 'standard' => 'SPL', 'family' => 'solana', 'pattern' => '/^[1-9A-HJ-NP-Za-km-z]{32,44}$/', 'coins' => ['USDT', 'USDC'], 'explorer' => 'https://solscan.io/tx/'],
        'POLYGON' => ['chain' => 'polygon', 'name' => 'Polygon', 'label' => 'Polygon (PoS)', 'standard' => 'Polygon', 'family' => 'evm', 'pattern' => self::EVM, 'coins' => ['USDT', 'USDC'], 'explorer' => 'https://polygonscan.com/tx/'],
        'ETHEREUM' => ['chain' => 'ethereum', 'name' => 'Ethereum', 'label' => 'Ethereum (ERC20)', 'standard' => 'ERC20', 'family' => 'evm', 'pattern' => self::EVM, 'coins' => ['USDT', 'USDC'], 'explorer' => 'https://etherscan.io/tx/'],
        'ARBITRUM' => ['chain' => 'arbitrum', 'name' => 'Arbitrum', 'label' => 'Arbitrum One', 'standard' => 'Arbitrum', 'family' => 'evm', 'pattern' => self::EVM, 'coins' => ['USDT', 'USDC'], 'explorer' => 'https://arbiscan.io/tx/'],
        'BASE' => ['chain' => 'base', 'name' => 'Base', 'label' => 'Base', 'standard' => 'Base', 'family' => 'evm', 'pattern' => self::EVM, 'coins' => ['USDC'], 'explorer' => 'https://basescan.org/tx/'],
        'OPTIMISM' => ['chain' => 'optimism', 'name' => 'Optimism', 'label' => 'OP Mainnet (Optimism)', 'standard' => 'Optimism', 'family' => 'evm', 'pattern' => self::EVM, 'coins' => ['USDT', 'USDC'], 'explorer' => 'https://optimistic.etherscan.io/tx/'],
        'AVALANCHE' => ['chain' => 'avalanche', 'name' => 'Avalanche', 'label' => 'Avalanche C-Chain', 'standard' => 'C-Chain', 'family' => 'evm', 'pattern' => self::EVM, 'coins' => ['USDT', 'USDC'], 'explorer' => 'https://snowtrace.io/tx/'],
        'PLASMA' => ['chain' => 'plasma', 'name' => 'Plasma', 'label' => 'Plasma', 'standard' => 'Plasma', 'family' => 'evm', 'pattern' => self::EVM, 'coins' => ['USDT'], 'explorer' => null],
    ];

    /**
     * The networks offered now, in the order they are shown; with a coin, only those it runs on.
     *
     * @return list<string>
     */
    public static function enabled(?string $coin = null): array
    {
        $wanted = array_map(
            fn (string $code): string => strtoupper(trim($code)),
            explode(',', (string) config('services.usdt.networks', self::DEFAULT)),
        );
        $codes = array_values(array_filter(array_unique($wanted), fn (string $code): bool => isset(self::ALL[$code])));
        $codes = $codes === [] ? [self::DEFAULT] : $codes;

        return $coin === null ? $codes : array_values(array_filter($codes, fn (string $code): bool => self::supports($code, $coin)));
    }

    public static function isEnabled(string $code, ?string $coin = null): bool
    {
        return in_array(strtoupper($code), self::enabled($coin), true);
    }

    /**
     * The coins offered now (USDT_COINS), each with at least one network to arrive on.
     *
     * @return list<string>
     */
    public static function coins(): array
    {
        $wanted = array_map(
            fn (string $code): string => strtoupper(trim($code)),
            explode(',', (string) config('services.usdt.coins', 'USDT')),
        );
        $coins = array_values(array_filter(array_unique($wanted), fn (string $coin): bool => isset(self::COINS[$coin]) && self::enabled($coin) !== []));

        return $coins === [] ? ['USDT'] : $coins;
    }

    public static function isCoin(string $coin): bool
    {
        return in_array(strtoupper($coin), self::coins(), true);
    }

    /** Whether ZiiroPay supports the coin on the network. */
    public static function supports(string $code, string $coin): bool
    {
        return in_array(strtoupper($coin), self::ALL[strtoupper($code)]['coins'] ?? [], true);
    }

    /** ZiiroPay's name for the network's chain ("tron", "bsc", ...). */
    public static function chain(string $code): string
    {
        return self::ALL[strtoupper($code)]['chain'] ?? self::ALL[self::DEFAULT]['chain'];
    }

    /** The network a chain name from ZiiroPay belongs to, if it is one we know. */
    public static function forChain(string $chain): ?string
    {
        $chain = strtolower(trim($chain));
        foreach (self::ALL as $code => $network) {
            if ($network['chain'] === $chain || strtolower($network['name']) === $chain || strtolower($code) === $chain) {
                return $code;
            }
        }

        return null;
    }

    public static function label(string $code): string
    {
        return self::ALL[strtoupper($code)]['label'] ?? strtoupper($code);
    }

    public static function name(string $code): string
    {
        return self::ALL[strtoupper($code)]['name'] ?? strtoupper($code);
    }

    /** Whether this looks like a real address on the network. */
    public static function isAddress(string $code, string $address): bool
    {
        $pattern = self::ALL[strtoupper($code)]['pattern'] ?? null;

        return $pattern !== null && (bool) preg_match($pattern, $address);
    }

    /** Where a transfer can be looked up on the network's public explorer, when it has one. */
    public static function explorerUrl(string $code, string $hash): ?string
    {
        $base = self::ALL[strtoupper($code)]['explorer'] ?? null;
        $hash = trim($hash);

        return $base !== null && $hash !== '' && ! str_starts_with(strtolower($hash), 'offchain') && ! str_starts_with($hash, 'oc_')
            ? $base.$hash
            : null;
    }

    /**
     * The offered networks as the app shows them, each with the offered coins it runs.
     *
     * @return list<array{code: string, chain: string, name: string, label: string, standard: string, family: string, coins: list<string>}>
     */
    public static function forApp(?string $coin = null): array
    {
        $coins = self::coins();

        return array_map(function (string $code) use ($coins): array {
            $network = self::ALL[$code];

            return [
                'code' => $code, 'chain' => $network['chain'], 'name' => $network['name'], 'label' => $network['label'],
                'standard' => $network['standard'], 'family' => $network['family'],
                'coins' => array_values(array_intersect($network['coins'], $coins)),
            ];
        }, self::enabled($coin));
    }

    /**
     * The offered coins as the app shows them.
     *
     * @return list<array{code: string, name: string, networks: int}>
     */
    public static function coinsForApp(): array
    {
        return array_map(fn (string $coin): array => ['code' => $coin, 'name' => self::COINS[$coin], 'networks' => count(self::enabled($coin))], self::coins());
    }
}
