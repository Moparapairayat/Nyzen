<?php

namespace App\Support;

/**
 * The networks USDT can be received on. Each one is a chain ZiiroPay makes addresses on, with the
 * name customers know it by and the shape of a real address there (money sent to anything else is
 * lost). Which ones are offered is USDT_NETWORKS; TRON stays first, as the one most people use.
 */
final class UsdtNetworks
{
    public const DEFAULT = 'TRC20';

    private const EVM = '/^0x[0-9a-fA-F]{40}$/';

    /**
     * The family groups networks that share one kind of address (every EVM network can share one
     * 0x address; BNB Smart Chain is listed on its own, as ZiiroPay gives it its own address).
     *
     * @var array<string, array{chain: string, name: string, label: string, standard: string, family: string, pattern: string}>
     */
    private const ALL = [
        'TRC20' => ['chain' => 'tron', 'name' => 'TRON', 'label' => 'TRON (TRC20)', 'standard' => 'TRC20', 'family' => 'tron', 'pattern' => '/^T[1-9A-HJ-NP-Za-km-z]{33}$/'],
        'BEP20' => ['chain' => 'bsc', 'name' => 'BNB Smart Chain', 'label' => 'BNB Smart Chain (BEP20)', 'standard' => 'BEP20', 'family' => 'bsc', 'pattern' => self::EVM],
        'SOL' => ['chain' => 'solana', 'name' => 'Solana', 'label' => 'Solana (SPL)', 'standard' => 'SPL', 'family' => 'solana', 'pattern' => '/^[1-9A-HJ-NP-Za-km-z]{32,44}$/'],
        'POLYGON' => ['chain' => 'polygon', 'name' => 'Polygon', 'label' => 'Polygon (PoS)', 'standard' => 'Polygon', 'family' => 'evm', 'pattern' => self::EVM],
    ];

    /**
     * The networks offered now, in the order they are shown.
     *
     * @return list<string>
     */
    public static function enabled(): array
    {
        $wanted = array_map(
            fn (string $code): string => strtoupper(trim($code)),
            explode(',', (string) config('services.usdt.networks', self::DEFAULT)),
        );
        $codes = array_values(array_filter(array_unique($wanted), fn (string $code): bool => isset(self::ALL[$code])));

        return $codes === [] ? [self::DEFAULT] : $codes;
    }

    public static function isEnabled(string $code): bool
    {
        return in_array(strtoupper($code), self::enabled(), true);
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
            if ($network['chain'] === $chain || strtolower($network['name']) === $chain) {
                return $code;
            }
        }

        return null;
    }

    public static function label(string $code): string
    {
        return self::ALL[strtoupper($code)]['label'] ?? strtoupper($code);
    }

    /** Whether this looks like a real address on the network. */
    public static function isAddress(string $code, string $address): bool
    {
        $pattern = self::ALL[strtoupper($code)]['pattern'] ?? null;

        return $pattern !== null && (bool) preg_match($pattern, $address);
    }

    /**
     * The offered networks as the app shows them.
     *
     * @return list<array{code: string, chain: string, name: string, label: string, standard: string, family: string}>
     */
    public static function forApp(): array
    {
        return array_map(function (string $code): array {
            $network = self::ALL[$code];

            return [
                'code' => $code, 'chain' => $network['chain'], 'name' => $network['name'], 'label' => $network['label'],
                'standard' => $network['standard'], 'family' => $network['family'],
            ];
        }, self::enabled());
    }
}
