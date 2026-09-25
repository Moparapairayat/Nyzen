import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export const bankTransferApi = {
  getBankTransferCreate() {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.create, { requiresAuth: true });
  },
  getBankTransferPreview(params: Record<string, any>) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.preview, {
      requiresAuth: true,
      params,
    });
  },
  createBankTransfer(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `bank-transfer:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.store, {
      requiresAuth: true,
      body: payload,
      headers: { 'Idempotency-Key': key },
    });
  },
  getBankTransferDetails(id: string | number) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.details(id), { requiresAuth: true });
  },
  /** Stops a transfer that hasn't left NyZen yet. */
  cancelBankTransfer(id: string | number) {
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.cancel(id), { requiresAuth: true, body: {} });
  },
  getBankTransferBeneficiaries(params?: { search?: string; limit?: number }) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.beneficiaries, {
      requiresAuth: true,
      params,
    });
  },
  /** Which bank a sort code, routing number, IFSC, BSB, SWIFT code or IBAN belongs to. */
  lookupBankDetails(params: { country: string; field: string; value: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.lookup, { requiresAuth: true, params });
  },
  /** Asks the recipient's bank whether the name matches the account (Confirmation of Payee and the like). */
  verifyBankAccountName(payload: Record<string, any>) {
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.verifyName, { requiresAuth: true, body: payload });
  },
};
