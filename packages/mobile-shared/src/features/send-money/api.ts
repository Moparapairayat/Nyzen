import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export const sendMoneyApi = {
  getWalletFavoriteRecipients(params?: { limit?: number }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRecipientFavorites, {
      requiresAuth: true,
      params,
    });
  },
  setWalletRecipientFavorite(payload: { recipient: string; favorite: boolean; alias?: string; is_trusted?: boolean }) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletRecipientFavorite, {
      requiresAuth: true,
      body: payload,
    });
  },
  getWalletTransferPreview(params: { recipient: string; amount: number; currency?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransferPreview, {
      requiresAuth: true,
      params,
    });
  },
  walletTransfer(
    payload: {
      recipient: string;
      amount: number;
      pin: string;
      note?: string;
      currency?: string;
      safety_confirmed?: boolean;
      biometric_confirmed?: boolean;
    },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletTransfer, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
};
