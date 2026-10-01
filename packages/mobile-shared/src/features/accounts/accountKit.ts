import type { CurrencyCode } from '../../lib/money/currencyStore';

export const SUPPORTED_CURRENCIES: CurrencyCode[] = ['USD', 'USDT', 'GBP', 'BDT'];

export const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US Dollar',
  USDT: 'Tether USD',
  GBP: 'British Pound',
  BDT: 'Bangladeshi Taka',
};

/** Flag emoji for a currency: ISO 4217 codes start with the issuing country (EUR → EU). */
export function flagForCurrency(currency: string): string {
  if (String(currency ?? '').toUpperCase() === 'USDT') return '\u20AE';
  const code = String(currency ?? '')
    .slice(0, 2)
    .toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((char) => 127397 + char.charCodeAt(0)));
}

/** The details a payer abroad needs, per currency, in the order they are usually asked for. */
export const ACCOUNT_FIELDS: Record<string, Array<{ key: string; label: string }>> = {
  USD: [
    { key: 'account_holder', label: 'Account holder' },
    { key: 'account_number', label: 'Account number' },
    { key: 'routing_number', label: 'Routing number (ACH)' },
    { key: 'wire_routing_number', label: 'Wire routing number' },
    { key: 'bic', label: 'SWIFT / BIC' },
    { key: 'account_type', label: 'Account type' },
    { key: 'bank_name', label: 'Bank name' },
    { key: 'bank_address', label: 'Bank address' },
  ],
  EUR: [
    { key: 'account_holder', label: 'Account holder' },
    { key: 'iban', label: 'IBAN' },
    { key: 'bic', label: 'BIC / SWIFT' },
    { key: 'bank_name', label: 'Bank name' },
    { key: 'bank_address', label: 'Bank address' },
  ],
  BDT: [
    { key: 'account_holder', label: 'Account holder' },
    { key: 'account_number', label: 'Account number' },
    { key: 'routing_number', label: 'Routing number' },
    { key: 'bank_name', label: 'Bank name' },
    { key: 'bank_address', label: 'Bank address' },
  ],
  GBP: [
    { key: 'account_holder', label: 'Account holder' },
    { key: 'account_number', label: 'Account number' },
    { key: 'sort_code', label: 'Sort code' },
    { key: 'iban', label: 'IBAN' },
    { key: 'bic', label: 'BIC / SWIFT' },
    { key: 'bank_name', label: 'Bank name' },
  ],
};

export type AccountDetailsState = 'ready' | 'requested' | 'review' | 'declined' | 'none';

/** Currencies you can get your own account details in today. */
export const DETAIL_CURRENCIES = ['USD', 'GBP', 'BDT'];

/** Where a currency's account details stand, read from the account-details reply. */
export function accountDetailsState(code: string, data: Record<string, any> | null | undefined): AccountDetailsState {
  if (!data) return 'none';
  const payload = data.account_details ?? data.details ?? null;
  const status = String(data.status ?? payload?.status ?? '').toLowerCase();
  if (payload && ACCOUNT_FIELDS[code]?.some((field) => String(payload[field.key] ?? '').trim())) return 'ready';
  if (/reject|declin|denied/.test(status)) return 'declined';
  if (/review|process/.test(status)) return 'review';
  if (/pend|request|submit/.test(status)) return 'requested';
  return 'none';
}

const RAIL_LABELS: Record<string, string> = {
  ach: 'ACH',
  wire: 'Wire',
  fedwire: 'Wire',
  sepa: 'SEPA',
  sepa_instant: 'SEPA Instant',
  fps: 'Faster Payments',
  faster_payments: 'Faster Payments',
  bacs: 'Bacs',
  chaps: 'CHAPS',
  swift: 'SWIFT',
};

/** A bank transfer's payment rail as people know it, e.g. "ach" → "ACH". */
export function railLabel(value: unknown): string {
  const key = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!key) return '';
  return RAIL_LABELS[key] ?? key.replace(/_/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
}
