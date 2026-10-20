import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts } from '../../../ui';
import { CoinMark } from './usdtMarks';

/** A way to top up one balance, as the app passes it between the add-money screens. */
export type AddMoneyMethod = {
  id?: string;
  name: string;
  subtitle: string;
  icon: string;
  speed: string;
  provider: string;
  methodCode: string;
  currency: string;
  entryCurrency?: string;
  walletCreditCurrency?: string;
  payableCurrency?: string;
  minAmount: number;
  maxAmount: number;
  feePercent: number;
  feeFixed: number;
  /** For stablecoins: the networks they can be sent on, as the server offers them. */
  networks?: { code: string; name: string }[];
  /** For stablecoins: the coins that land on this balance (USDT, and USDC on USD). */
  coins?: Array<'USDT' | 'USDC'>;
};

export const TOP_UP_CURRENCIES = [
  { code: 'USD', name: 'US Dollar', flag: '🇺🇸' },
  { code: 'USDT', name: 'Tether USD', flag: '\u20AE' },
  { code: 'GBP', name: 'British Pound', flag: '🇬🇧' },
  { code: 'BDT', name: 'Bangladeshi Taka', flag: '🇧🇩' },
] as const;

const KNOWN_CODES = new Set<string>(TOP_UP_CURRENCIES.map((item) => item.code));

export function normalizeTopUpCurrency(value: unknown, fallback = 'USD'): string {
  const code = String(value ?? '').trim().toUpperCase();
  return KNOWN_CODES.has(code) ? code : fallback;
}

export function currencyFlag(code: string): string {
  return TOP_UP_CURRENCIES.find((item) => item.code === code)?.flag ?? '🏳️';
}

export function currencyName(code: string): string {
  return TOP_UP_CURRENCIES.find((item) => item.code === code)?.name ?? code;
}

const toNumber = (value: unknown, fallback = 0): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

/** "TRON, BNB Smart Chain or Solana": the networks USDT can be sent on, as the server lists them. */
export function usdtNetworkNames(networks: unknown): string {
  const names = (Array.isArray(networks) ? networks : [])
    .map((network: any) => String(network?.name ?? '').trim())
    .filter(Boolean);
  if (names.length === 0) return 'TRON (TRC20)';
  if (names.length === 1) return names[0];
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

/** Turns the API's method rows into methods for one currency, once each. */
export function toAddMoneyMethods(rows: unknown, currency: string): AddMoneyMethod[] {
  const list = Array.isArray(rows) ? rows : [];
  const unique = new Map<string, AddMoneyMethod>();

  list.forEach((method: any, index: number) => {
    const methodCode = String(method?.method_code ?? `METHOD_${index + 1}`).trim().toUpperCase();
    const methodName = String(method?.method?.name ?? method?.name ?? methodCode.replace(/_/g, ' ')).trim();
    const methodCurrency = normalizeTopUpCurrency(method?.currency, currency);
    if (methodCurrency !== currency) return;
    const key = `${methodCode}:${methodCurrency}`;
    if (unique.has(key)) return;

    const provider = String(method?.provider ?? 'NyZen').trim() || 'NyZen';
    const minAmount = Math.max(0.01, toNumber(method?.min_amount, 1));
    const bkash = methodCode === 'BKASH_PGW';
    const card = methodCode === 'CARD_GATEWAY';
    const usdt = methodCode === 'USDT_TRC20';
    const coins = (Array.isArray(method?.coins) ? method.coins : ['USDT'])
      .map((coin: unknown) => String(coin).toUpperCase())
      .filter((coin: string): coin is 'USDT' | 'USDC' => coin === 'USDT' || coin === 'USDC');
    const paidIn = String(method?.entry_currency ?? method?.payable_currency ?? '').trim().toUpperCase();
    unique.set(key, {
      id: key,
      name: bkash ? 'bKash' : card ? 'Debit or credit card' : usdt ? (coins.length > 1 ? 'Stablecoins' : 'USDT') : methodName,
      subtitle: usdt
        ? `Send ${coins.join(' or ')} on ${usdtNetworkNames(method?.networks)} to your own address`
        : bkash
        ? paidIn && paidIn !== methodCurrency
          ? `Pay in ${paidIn}, added as ${methodCurrency}`
          : 'Pay from your bKash account'
        : card
          ? `Pay in ${methodCurrency} with your card`
          : `${methodCurrency} via ${provider}`,
      icon: bkash ? 'mfs' : card ? 'card' : 'wallet',
      speed: String(method?.estimated_settlement ?? 'Instant').trim() || 'Instant',
      provider,
      methodCode,
      currency: methodCurrency,
      entryCurrency: String(method?.entry_currency ?? '').trim().toUpperCase() || undefined,
      walletCreditCurrency: String(method?.wallet_credit_currency ?? '').trim().toUpperCase() || undefined,
      payableCurrency: String(method?.payable_currency ?? '').trim().toUpperCase() || undefined,
      minAmount,
      maxAmount: Math.max(minAmount, toNumber(method?.max_amount, 50000)),
      feePercent: Math.max(0, toNumber(method?.fee_percent ?? method?.processing_fee_percent, 0)),
      feeFixed: Math.max(0, toNumber(method?.fee_fixed ?? method?.processing_fee_fixed, 0)),
      networks: Array.isArray(method?.networks)
        ? method.networks
            .map((network: any) => ({ code: String(network?.code ?? ''), name: String(network?.name ?? '') }))
            .filter((network: { code: string; name: string }) => network.code !== '')
        : undefined,
      coins: usdt ? (coins.length > 0 ? coins : ['USDT']) : undefined,
    });
  });

  return Array.from(unique.values());
}

/** How fast the money lands, in words a customer would use. */
export function speedLabel(method: Pick<AddMoneyMethod, 'speed'>): string {
  const speed = String(method.speed ?? '').trim();
  if (!speed || /sheet|native|instant/i.test(speed)) return 'Arrives instantly';
  return speed;
}

/** The fee in full: "No fee", "1.5% fee", "0.2 USDT + 1.5%". USDT's fee is in USDT, whichever balance it goes to. */
export function feeDetail(method: Pick<AddMoneyMethod, 'feePercent' | 'feeFixed' | 'currency' | 'methodCode'>): string {
  const unit = method.methodCode === 'USDT_TRC20' ? 'USDT' : method.currency;
  const fixed = method.feeFixed ? `${Number(method.feeFixed.toFixed(2))} ${unit}` : '';
  const percent = method.feePercent ? `${Number(method.feePercent.toFixed(2))}%` : '';
  if (!fixed && !percent) return 'No fee';
  if (fixed && percent) return `${fixed} + ${percent} fee`;
  return `${fixed || percent} fee`;
}

/** A balance's mark: Tether's for USDT, the country's flag for the rest. */
export function CurrencyMark({ code, size = 24 }: { code: string; size?: number }) {
  if (code === 'USDT') return <CoinMark coin="USDT" size={size} />;
  return <Text style={{ fontSize: Math.round(size * 0.86), lineHeight: Math.round(size * 1.08) }}>{currencyFlag(code)}</Text>;
}

export function feeLabel(method: Pick<AddMoneyMethod, 'feePercent' | 'feeFixed'>): string {
  if (!method.feePercent && !method.feeFixed) return 'No fee';
  if (method.feePercent && !method.feeFixed) return `${method.feePercent}% fee`;
  return 'Fee applies';
}

type MethodMarkProps = {
  method: Pick<AddMoneyMethod, 'methodCode' | 'icon' | 'coins'>;
  size?: number;
  colors: { primary: string; primarySoft: string; surface?: string };
};

/** A method's mark: bKash's pink tile, or an icon in the brand tint. */
export function MethodMark({ method, size = 44, colors }: MethodMarkProps) {
  if (method.methodCode === 'USDT_TRC20') {
    if ((method.coins?.length ?? 0) < 2) return <CoinMark coin="USDT" size={size} />;
    // Both coins, Tether in front and USD Coin peeking out behind it.
    const small = Math.round(size * 0.74);
    return (
      <View style={{ width: size, height: size }}>
        <View style={{ position: 'absolute', right: 0, top: 0 }}>
          <CoinMark coin="USDC" size={small} />
        </View>
        <View style={[markStyles.ring, { borderRadius: small / 2 + 2, backgroundColor: colors.surface ?? '#FFFFFF' }]}>
          <CoinMark coin="USDT" size={small} />
        </View>
      </View>
    );
  }
  if (method.methodCode === 'BKASH_PGW') {
    return (
      <View style={[markStyles.tile, { width: size, height: size, borderRadius: size / 2, backgroundColor: '#E2136E' }]}>
        <Text style={[markStyles.bkash, { fontSize: Math.round(size * 0.46) }]}>b</Text>
      </View>
    );
  }
  return (
    <View style={[markStyles.tile, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primarySoft }]}>
      <AppIcon name={method.methodCode === 'CARD_GATEWAY' ? 'card' : 'wallet'} size={Math.round(size * 0.46)} color={colors.primary} />
    </View>
  );
}

const markStyles = StyleSheet.create({
  ring: { position: 'absolute', left: 0, bottom: 0, padding: 2 },
  tile: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  bkash: {
    fontFamily: fonts.bold,
    color: '#FFFFFF',
    marginTop: -2,
  },
});
