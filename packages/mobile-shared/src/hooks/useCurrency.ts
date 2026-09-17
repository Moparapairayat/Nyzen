import { useMemo, useSyncExternalStore } from 'react';
import {
  CurrencyCode,
  getCurrencySnapshot,
  getCurrencySymbol,
  subscribeCurrency,
} from '../services/currencyStore';

export type CurrencyTokens = {
  currency: CurrencyCode;
  symbol: string;
};

export function useCurrencyCode(): CurrencyCode {
  return useSyncExternalStore(subscribeCurrency, getCurrencySnapshot, getCurrencySnapshot);
}

export function useCurrency(): CurrencyTokens {
  const currency = useCurrencyCode();

  return useMemo(
    () => ({
      currency,
      symbol: getCurrencySymbol(currency),
    }),
    [currency],
  );
}
