import {
  DEMO_RATES,
  DEMO_SPREAD_PERCENT,
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  buildWalletSummary,
  convertDemoQuote,
  makeDemoQuote,
  ok,
  rateBetween,
} from '../core';
import { UI_ROUTES } from '../../lib/api/routes';
import { getActiveCurrency } from '../../lib/money/currencyStore';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.fxRates) {
    const base = String(params.base ?? getActiveCurrency()).toUpperCase();
    return ok({
      base,
      spread_percent: DEMO_SPREAD_PERCENT.toFixed(2),
      rates: Object.keys(DEMO_RATES)
        .filter((code) => code !== base)
        .map((code) => ({
          currency: code,
          mid_rate: rateBetween(base, code).toFixed(8),
          rate: (rateBetween(base, code) * (1 - DEMO_SPREAD_PERCENT / 100)).toFixed(8),
        })),
    });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.walletConvertQuote) return ok({ quote: makeDemoQuote(payload) });
  if (path === UI_ROUTES.user.walletConvert) {
    const conversion = convertDemoQuote(String(payload.quote_id ?? ''));
    return ok({ conversion, wallet: buildWalletSummary() });
  }
  return undefined;
}

export const convertRoutes: DemoRoutes = { get, post };
