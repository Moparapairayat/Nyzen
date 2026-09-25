import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';
import { toAccountDetails } from '../../lib/api/accountDetails';

export const accountsApi = {
  /** Everyone who has paid into a currency's account details, with their totals and latest payments. */
  getAccountPayers(currency: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.accountPayers, { requiresAuth: true, params: { currency } });
  },
  /**
   * The bank details that let others pay into a currency balance. They are the user's NyZen bank
   * account in that currency; a currency with no bank account product reads as "unsupported".
   */
  getAccountDetails(currency: string) {
    const code = currency.toUpperCase();
    return accountsApi
      .getBankAccountDetails(code)
      .then((data) => toAccountDetails(code, data))
      .catch((error: any) => {
        if (Number(error?.status) === 404) return toAccountDetails(code, null);
        throw error;
      });
  },
  /** Opens the bank account behind a currency's account details; the setup fee is taken from the balance. */
  requestAccountDetails(
    currency: string,
    extra?: { purpose?: string; monthly_volume?: string; confirmed?: boolean; full_name?: string; address?: string },
  ) {
    const { confirmed: _confirmed, ...rest } = extra ?? {};
    return accountsApi
      .openBankAccount({ currency: currency.toUpperCase(), ...rest })
      .then((data) => toAccountDetails(currency.toUpperCase(), { ...data, supported_account: {} }));
  },
  getBankAccounts() {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.account, { requiresAuth: true });
  },
  getBankAccountDetails(id: string | number) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.accountDetails(id), { requiresAuth: true });
  },
  openBankAccount(payload: Record<string, any>) {
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.account, {
      requiresAuth: true,
      body: payload,
    });
  },
  payDueBankAccount(id: string | number) {
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.payDueAccount(id), {
      requiresAuth: true,
      body: {},
    });
  },
};
