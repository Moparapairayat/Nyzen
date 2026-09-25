import { currencyDecimals } from '../design/money';
import * as SecureStore from 'expo-secure-store';

export type CurrencyCode = 'USD' | 'EUR' | 'GBP' | 'BDT';

const CURRENCY_KEY = 'currency_code';
const allowedCurrencies: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'BDT'];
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
    case 'EUR':
      return '\u20AC';
    case 'GBP':
      return '\u00A3';
    case 'BDT':
      return '\u09F3';
    case 'USD':
    default:
      return '$';
  }
}

export function formatCurrencyAmount(amount: number | string, code?: CurrencyCode): string {
  const value =
    typeof amount === 'string'
      ? Number(amount.replace(/[^0-9.-]/g, ''))
      : Number(amount);
  const safe = Number.isFinite(value) ? value : 0;
  const resolved = resolveCurrency(code ?? getActiveCurrency());
  const decimals = currencyDecimals(resolved);
  const [whole, fraction] = Math.abs(safe).toFixed(decimals).split('.');
  // Group thousands (12000 -> 12,000); toFixed alone printed "$12000.00".
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = safe < 0 ? '-' : '';
  return `${sign}${getCurrencySymbol(code)}${grouped}${fraction ? `.${fraction}` : ''}`;
}

// Currencies money can be paid out in abroad, beyond the four the app holds.
const PAYOUT_SYMBOLS: Record<string, string> = {
  INR: '₹',
  AUD: 'A$',
  CAD: 'CA$',
  SGD: 'S$',
  AED: 'AED ',
  PKR: 'Rs ',
  CHF: 'CHF ',
  JPY: '¥',
};

/** Any currency, not just the four balances: "AED 500.00", "₹4,120.00", "$12.00". */
export function formatMoney(amount: number | string, code: string): string {
  const upper = String(code ?? '').toUpperCase();
  if ((allowedCurrencies as string[]).includes(upper)) return formatCurrencyAmount(amount, upper as CurrencyCode);
  const value = typeof amount === 'string' ? Number(amount.replace(/[^0-9.-]/g, '')) : Number(amount);
  const safe = Number.isFinite(value) ? value : 0;
  const [whole, fraction] = Math.abs(safe).toFixed(currencyDecimals(upper)).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const symbol = PAYOUT_SYMBOLS[upper] ?? `${upper} `;
  return `${safe < 0 ? '-' : ''}${symbol}${grouped}${fraction ? `.${fraction}` : ''}`;
}

export function formatSignedAmount(amount: number | string, code?: CurrencyCode): string {
  const value =
    typeof amount === 'string'
      ? Number(amount.replace(/[^0-9.-]/g, ''))
      : Number(amount);
  const safe = Number.isFinite(value) ? value : 0;
  const sign = safe < 0 ? '-' : '+';
  return `${sign}${formatCurrencyAmount(Math.abs(safe), code)}`;
}
