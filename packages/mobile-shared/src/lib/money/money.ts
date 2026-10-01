/**
 * Money formatting for every amount the UI shows.
 *
 * Replaces ad-hoc `toFixed(2)`, which printed `$12000.00` with no grouping and
 * would show the wrong number of decimals for currencies like JPY (0) or
 * BHD (3).
 */

const LOCALE = 'en-US';

// Minor-unit exponents for currencies that do not use two decimals.
const EXPONENT: Record<string, number> = {
  JPY: 0,
  KRW: 0,
  VND: 0,
  CLP: 0,
  ISK: 0,
  BHD: 3,
  KWD: 3,
  OMR: 3,
  JOD: 3,
  TND: 3,
};

export function currencyDecimals(currency: string): number {
  return EXPONENT[currency.toUpperCase()] ?? 2;
}

export type MoneyParts = {
  sign: '' | '+' | '−';
  symbol: string;
  whole: string;
  fraction: string;
  decimalSeparator: string;
};

function fallbackGroup(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Split an amount into parts so the whole and fraction can be styled differently. */
export function moneyParts(
  amount: number,
  currency = 'USD',
  options: { signed?: boolean } = {},
): MoneyParts {
  const code = currency.toUpperCase();
  const decimals = currencyDecimals(code);
  const absolute = Math.abs(Number.isFinite(amount) ? amount : 0);
  const sign: MoneyParts['sign'] = options.signed && amount !== 0 ? (amount > 0 ? '+' : '−') : '';

  try {
    const parts = new Intl.NumberFormat(LOCALE, {
      style: 'currency',
      currency: code,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).formatToParts(absolute);

    const pick = (kind: string) =>
      parts
        .filter((part) => part.type === kind)
        .map((part) => part.value)
        .join('');

    const whole = parts
      .filter((part) => part.type === 'integer' || part.type === 'group')
      .map((part) => part.value)
      .join('');

    return {
      sign,
      symbol: pick('currency'),
      whole,
      fraction: pick('fraction'),
      decimalSeparator: pick('decimal') || '.',
    };
  } catch {
    const [intPart, fracPart = ''] = absolute.toFixed(decimals).split('.');
    return {
      sign,
      // Intl knows no USDT (not an ISO code), so it gets Tether's ₮ like the other balances' signs.
      symbol: code === 'USD' ? '$' : code === 'USDT' ? '₮' : `${code} `,
      whole: fallbackGroup(intPart),
      fraction: fracPart,
      decimalSeparator: '.',
    };
  }
}

export function formatMoney(amount: number, currency = 'USD', options: { signed?: boolean } = {}): string {
  const p = moneyParts(amount, currency, options);
  const fraction = p.fraction ? `${p.decimalSeparator}${p.fraction}` : '';
  return `${p.sign}${p.symbol}${p.whole}${fraction}`;
}
