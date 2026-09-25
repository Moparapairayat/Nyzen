import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet } from '../../lib/api/transport';
import type { DashboardData } from '../../lib/api/types';

export const homeApi = {
  getDashboard() {
    return backendGet<DashboardData>(UI_ROUTES.user.dashboard, { requiresAuth: true }, (payload) => {
      const safe = payload && typeof payload === 'object' ? payload : {};
      const user = safe?.user && typeof safe.user === 'object' ? safe.user : {};

      return {
        user,
        kyc_data: safe?.kyc_data,
        home: safe?.home && typeof safe.home === 'object' ? safe.home : undefined,
        wallet: safe?.wallet && typeof safe.wallet === 'object' ? safe.wallet : undefined,
        wallets: Array.isArray(safe?.wallets) ? safe.wallets : [],
        supported_currencies: Array.isArray(safe?.supported_currencies) ? safe.supported_currencies : [],
        active_currency: typeof safe?.active_currency === 'string' ? safe.active_currency : undefined,
      } as DashboardData;
    });
  },
};
