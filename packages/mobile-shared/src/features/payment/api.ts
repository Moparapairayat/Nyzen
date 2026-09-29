import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export const paymentApi = {
  createWalletPayment(
    payload: {
      /** The NyZen account paid: @username, phone, email or wallet ID. */
      recipient: string;
      merchant: string;
      amount: number;
      pin: string;
      reference?: string;
      note?: string;
      offer_id?: string;
      currency?: string;
      coupon_id?: string;
      coupon_code?: string;
    },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletPaymentCreate, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getWalletPaymentHistory(params?: { page?: number; limit?: number; status?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletPaymentHistory, {
      requiresAuth: true,
      params,
    });
  },
};
