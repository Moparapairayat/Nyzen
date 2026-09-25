import { UI_ROUTES } from '../../lib/api/routes';
import { backendPost } from '../../lib/api/transport';

export const convertApi = {
  /** A short-lived quote: the exact amounts a conversion would move. */
  createConvertQuote(payload: { from_currency: string; to_currency: string; amount: string }) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletConvertQuote, {
      requiresAuth: true,
      body: payload,
    });
  },
  /** Convert at a quote. Retrying with the same quote never converts twice. */
  convertCurrency(payload: { quote_id: string }, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletConvert, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
};
