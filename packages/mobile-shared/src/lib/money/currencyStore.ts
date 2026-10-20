import { currencyDecimals } from './money';
import * as SecureStore from 'expo-secure-store';

export type CurrencyCode = 'USD' | 'USDT';

/**
 * The balances a customer holds, in the order the app shows them: dollars and USDT. Pounds and
 * taka are only ever paid out (bank transfers, mobile wallets, bills), never held.
 */
export const WALLET_CURRENCIES: CurrencyCode[] = ['USD', 'USDT'];

const CURRENCY_KEY = 'currency_code';
const allowedCurrencies: CurrencyCode[] = WALLET_CURRENCIES;
const listeners = new Set<() => void>();

export function getCurrencySnapshot(): CurrencyCode {
  return resolveCurrency((globalThis as any).__nyzenCurrency as CurrencyCode | undefined);
}

export function subscribeCurrency(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifyCurrency() {
  listeners.forEach((listener) => listener());
}

export function resolveCurrency(code?: CurrencyCode | null): CurrencyCode {
  if (code && allowedCurrencies.includes(code)) {
    return code;
  }
  return 'USD';
}

export async function getCurrency(): Promise<CurrencyCode | null> {
  const raw = await SecureStore.getItemAsync(CURRENCY_KEY);
  if (raw && allowedCurrencies.includes(raw as CurrencyCode)) {
    return raw as CurrencyCode;
  }
  return null;
}

export async function setCurrency(code: CurrencyCode) {
  await SecureStore.setItemAsync(CURRENCY_KEY, code);
}

export async function applyCurrency(code: CurrencyCode) {
  const resolved = resolveCurrency(code);
  (globalThis as any).__nyzenCurrency = resolved;
  notifyCurrency();
  await setCurrency(resolved);
}

export function getActiveCurrency(): CurrencyCode {
  return getCurrencySnapshot();
}

export function getCurrencySymbol(code?: CurrencyCode): string {
  const resolved = resolveCurrency(code ?? getActiveCurrency());
  switch (resolved) {
    case 'USDT':
      return '\u20AE';
    case 'USD':
    default:
      return '$';
  }
}

const toNumber = (amount: number | string) => {
  const value = typeof amount === 'string' ? Number(amount.replace(/[^0-9.-]/g, '')) : Number(amount);
  return Number.isFinite(value) ? value : 0;
};

/** Groups thousands (12000 -> 12,000); toFixed alone printed "$12000.00". */
const grouped = (value: number, decimals: number) => {
  const [whole, fraction] = Math.abs(value).toFixed(decimals).split('.');
  return `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction ? `.${fraction}` : ''}`;
};

/**
 * An amount in one of the wallet's currencies, or the active one when none is given.
 * A code outside the two (a payout in BDT or INR, a card in AED) is shown in its own currency
 * rather than falling back to dollars.
 */
export function formatCurrencyAmount(amount: number | string, code?: CurrencyCode | string | null): string {
  const upper = String(code ?? '').trim().toUpperCase();
  if (upper && !(allowedCurrencies as string[]).includes(upper)) return formatMoney(amount, upper);
  const safe = toNumber(amount);
  const resolved = resolveCurrency((upper || getActiveCurrency()) as CurrencyCode);
  return `${safe < 0 ? '-' : ''}${getCurrencySymbol(resolved)}${grouped(safe, currencyDecimals(resolved))}`;
}

// Currencies money is paid out in, beyond the two the app holds.
const PAYOUT_SYMBOLS: Record<string, string> = {
  BDT: '৳',
  GBP: '£',
  EUR: '€',
  INR: '₹',
  AUD: 'A$',
  CAD: 'CA$',
  SGD: 'S$',
  AED: 'AED ',
  PKR: 'Rs ',
  CHF: 'CHF ',
  JPY: '¥',
};

/** Any currency, not just the two balances: "৳1,500.00", "AED 500.00", "$12.00". */
export function formatMoney(amount: number | string, code: string): string {
  const upper = String(code ?? '').trim().toUpperCase();
  if ((allowedCurrencies as string[]).includes(upper)) return formatCurrencyAmount(amount, upper);
  const safe = toNumber(amount);
  const symbol = PAYOUT_SYMBOLS[upper] ?? `${upper} `;
  return `${safe < 0 ? '-' : ''}${symbol}${grouped(safe, currencyDecimals(upper))}`;
}

