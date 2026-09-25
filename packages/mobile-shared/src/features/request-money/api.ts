import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export const requestMoneyApi = {
  createWalletRequestMoney(
    payload: { recipient: string; amount: number; note?: string; expiry_minutes?: number; currency?: string },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletRequestMoneyCreate, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  respondWalletRequestMoney(
    requestId: string,
    payload: { action: 'approve' | 'reject'; pin?: string; note?: string },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletRequestMoneyRespond(requestId), {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getRequestMoneyHistory() {
    return requestMoneyApi.getWalletRequestMoneyHistory({ page: 1, limit: 100 }).then((data) => ({
      request_moneys: data?.request_moneys ?? [],
      pagination: data?.pagination,
    }));
  },
  getWalletRequestMoneyHistory(params?: { page?: number; limit?: number; status?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRequestMoneyHistory, {
      requiresAuth: true,
      params,
    });
  },
};
