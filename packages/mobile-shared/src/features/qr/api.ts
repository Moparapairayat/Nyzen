import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export const qrApi = {
  getMyQrCode(params?: { amount?: number | string; note?: string; currency?: string }) {
    const query: Record<string, any> = {};
    if (params?.currency) {
      query.currency = String(params.currency).trim().toUpperCase();
    }
    if (params?.amount !== undefined && params?.amount !== null && String(params.amount).trim() !== '') {
      query.amount = params.amount;
    }
    if (params?.note !== undefined && params?.note !== null && String(params.note).trim() !== '') {
      query.note = String(params.note).trim();
    }

    return backendGet<Record<string, any>>(
      UI_ROUTES.user.qrCode,
      {
        requiresAuth: true,
        params: Object.keys(query).length ? query : undefined,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  scanQrCode(payload: { code: string }) {
    return backendPost<Record<string, any>>(
      UI_ROUTES.user.qrCodeScan,
      {
        requiresAuth: true,
        body: payload,
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  removeMyQrCode() {
    return backendPost<Record<string, any>>(
      UI_ROUTES.user.qrCodeRemove,
      {
        requiresAuth: true,
        body: {},
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
};
