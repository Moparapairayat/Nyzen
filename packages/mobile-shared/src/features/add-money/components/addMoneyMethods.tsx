import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AppIcon } from '../../../ui/AppIcon';
import { fonts } from '../../../ui';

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
    const paidIn = String(method?.entry_currency ?? method?.payable_currency ?? '').trim().toUpperCase();
    unique.set(key, {
      id: key,
      name: bkash ? 'bKash' : card ? 'Debit or credit card' : usdt ? 'USDT' : methodName,
      subtitle: usdt
        ? 'Send USDT on TRON (TRC20) to your own address'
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

export function feeLabel(method: Pick<AddMoneyMethod, 'feePercent' | 'feeFixed'>): string {
  if (!method.feePercent && !method.feeFixed) return 'No fee';
  if (method.feePercent && !method.feeFixed) return `${method.feePercent}% fee`;
  return 'Fee applies';
}

type MethodMarkProps = {
  method: Pick<AddMoneyMethod, 'methodCode' | 'icon'>;
  size?: number;
  colors: { primary: string; primarySoft: string };
};

/** A method's mark: bKash's pink tile, or an icon in the brand tint. */
export function MethodMark({ method, size = 44, colors }: MethodMarkProps) {
  if (method.methodCode === 'USDT_TRC20') {
    return (
      <View style={[markStyles.tile, { width: size, height: size, borderRadius: size / 2, backgroundColor: '#26A17B' }]}>
        <Text style={[markStyles.bkash, { fontSize: Math.round(size * 0.48) }]}>₮</Text>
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
