import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export const billPayApi = {
  createWalletBillPay(
    payload: {
      category: string;
      biller_id?: string;
      biller: string;
      account_number: string;
      amount: number;
      pin: string;
      billing_month?: string;
      customer_name?: string;
      note?: string;
      currency?: string;
    },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletBillPayCreate, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  /** Removes saved billers; answers with the ones left. */
  deleteSavedBillers(ids: number[]) {
    return backendPost<{ deleted: number; saved_billers: any[] }>(UI_ROUTES.user.walletBillPaySavedDelete, {
      requiresAuth: true,
      body: { ids },
    });
  },
  getWalletBillPayCreate() {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletBillPayCreate, {
      requiresAuth: true,
    });
  },
  getWalletBillPayPreview(params: {
    category: string;
    biller_id?: string;
    biller?: string;
    account_number: string;
    amount: number;
    billing_month?: string;
    customer_name?: string;
    currency?: string;
  }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletBillPayPreview, {
      requiresAuth: true,
      params,
    });
  },
};
