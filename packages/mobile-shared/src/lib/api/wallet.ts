import { UI_ROUTES } from './routes';
import { backendGet, backendPost } from './transport';

export const walletApi = {
  getWalletSummary(currency?: string) {
    const query = currency ? `?currency=${encodeURIComponent(currency)}` : '';
    return backendGet<Record<string, any>>(`${UI_ROUTES.user.walletSummary}${query}`, { requiresAuth: true }, (payload) => {
      const wallet = payload?.wallet && typeof payload.wallet === 'object' ? payload.wallet : {};
      const balance = Number(wallet.available_balance ?? wallet.balance ?? 0);

      return {
        wallet: {
          available_balance: Number.isFinite(balance) ? balance : 0,
          current_balance: Number.isFinite(Number(wallet.current_balance))
            ? Number(wallet.current_balance)
            : Number.isFinite(balance)
              ? balance
              : 0,
          ledger_balance: Number.isFinite(Number(wallet.ledger_balance))
            ? Number(wallet.ledger_balance)
            : Number.isFinite(balance)
              ? balance
              : 0,
          currency: String(wallet.currency ?? 'USD').toUpperCase(),
          status: String(wallet.status ?? 'active'),
        },
        wallets: Array.isArray(payload?.wallets) ? payload.wallets : [],
        supported_currencies: Array.isArray(payload?.supported_currencies) ? payload.supported_currencies : [],
        active_currency: String(payload?.active_currency ?? wallet.currency ?? 'USD').toUpperCase(),
        total_balance: Number(payload?.total_balance ?? balance ?? 0),
      };
    });
  },
  getWalletTransactions(params?: {
    page?: number;
    limit?: number;
    type?: string;
    category?: string;
    direction?: string;
    status?: string;
    currency?: string;
    display_currency?: string;
    order?: string;
    search?: string;
    /** Inclusive dates, YYYY-MM-DD. */
    from?: string;
    to?: string;
  }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransactions, {
      requiresAuth: true,
      params,
    });
  },
  getWalletTransactionDetails(reference: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransactionDetails(reference), { requiresAuth: true });
  },
  getWalletTransactionStatus(reference: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransactionStatus(reference), { requiresAuth: true });
  },
  getWalletTransactionReceipt(reference: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransactionReceipt(reference), { requiresAuth: true });
  },
  resolveWalletRecipient(identifier: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRecipientResolve, {
      requiresAuth: true,
      params: { identifier },
    });
  },
  getWalletRecentRecipients(params?: { limit?: number }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRecipientRecent, {
      requiresAuth: true,
      params,
    });
  },
  getReceivedRequestHistory() {
    return walletApi.getWalletRequestMoneyReceivedHistory({ page: 1, limit: 100 }).then((data) => ({
      requested_moneys: data?.requested_moneys ?? [],
      pagination: data?.pagination,
    }));
  },
  applyBenefitCoupon(
    couponId: string,
    payload?: { amount?: number; merchant?: string; note?: string; preview?: boolean },
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.benefits.couponApply(couponId), {
      requiresAuth: true,
      body: payload ?? {},
    });
  },
  getWalletRequestMoneyReceivedHistory(params?: { page?: number; limit?: number; status?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRequestMoneyReceivedHistory, {
      requiresAuth: true,
      params,
    });
  },
};
