import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export const kycApi = {
  startDiditKycSession(payload?: { force_new?: boolean }) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.kycDiditSession, {
      requiresAuth: true,
      body: payload ?? {},
    });
  },
  getDiditKycSessionStatus(params?: { refresh?: boolean }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.kycDiditSession, {
      requiresAuth: true,
      params: params?.refresh ? { refresh: 1 } : undefined,
    });
  },
};
