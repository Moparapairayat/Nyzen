import { apiV2 } from '../../lib/api/client';
import { UI_ROUTES } from '../../lib/api/routes';
import { ensureSuccess } from '../../lib/api/helpers';
import { get, post } from '../../lib/api/transport';
import type { ApiResponse } from '../../lib/api/types';

export const mfsApi = {
  getMfsCatalog() {
    return get<Record<string, any>>(UI_ROUTES.mfs.create, undefined, apiV2);
  },
  getMfsPreview(params: {
    provider_id?: string;
    provider_name?: string;
    service_type: string;
    wallet_type: string;
    account_number: string;
    recipient_name?: string;
    purpose: string;
    amount: number;
    currency?: string;
    country?: string;
    payout_currency?: string;
    /** Whether `amount` is what leaves the balance or what arrives. */
    amount_side?: 'send' | 'receive';
    /** Add the recipient's cash-out fee, so they keep the full amount. */
    cover_cash_out?: boolean;
  }) {
    return get<Record<string, any>>(UI_ROUTES.mfs.preview, params, apiV2);
  },
  createMfs(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `mfs:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.mfs.store, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getMfsDetails(id: string | number) {
    return get<Record<string, any>>(UI_ROUTES.mfs.details(id), undefined, apiV2);
  },
  /** Stops a wallet transfer that hasn't left NyZen yet. */
  cancelMfs(id: string | number) {
    return post<Record<string, any>>(UI_ROUTES.mfs.cancel(id), {}, apiV2);
  },
  /** Asks the wallet whose name a number or UPI ID is registered to. */
  verifyMfsAccount(payload: { country: string; provider_id: string; account_number: string }) {
    return post<Record<string, any>>(UI_ROUTES.mfs.verifyAccount, payload, apiV2);
  },
};
