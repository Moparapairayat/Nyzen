import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export type UsdtDeposit = {
  id: number;
  amount: number;
  credited_amount: number;
  status: 'credited' | 'checking' | 'rejected';
  tx_hash: string;
  transaction_ref?: string | null;
  created_at?: string | null;
};

export type UsdtDepositInfo = {
  address: string;
  network: string;
  asset: string;
  credits_currency: string;
  min_deposit: number;
  review_above: number;
  fee_percent: number;
  fee_fixed?: number;
  /** The address shown before this one; still watched, so money sent there arrives too. */
  previous_address?: { address: string; changed_at: string | null } | null;
  deposits: UsdtDeposit[];
};

export const addMoneyApi = {
  /** The customer's own USDT (TRC20) address, made on first use, and what has arrived on it. */
  getUsdtDeposit() {
    return backendGet<UsdtDepositInfo>(UI_ROUTES.user.usdtDeposit, { requiresAuth: true });
  },
  /** Looks for a deposit now, rather than waiting for the network to tell us. */
  checkUsdtDeposit() {
    return backendPost<UsdtDepositInfo>(UI_ROUTES.user.usdtDepositCheck, { requiresAuth: true });
  },
  createWalletAddMoneyIntent(
    payload: { method_code: string; amount: number; currency?: string; note?: string },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletAddMoneyIntent, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  confirmWalletAddMoneyIntent(
    intentId: string,
    payload?: { provider_reference?: string; note?: string },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletAddMoneyConfirm(intentId), {
      requiresAuth: true,
      body: payload ?? {},
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getAddMoneyMethods(params?: { currency?: string }) {
    return addMoneyApi.getWalletAddMoneyMethods(params).then((data) => ({
      methods: Array.isArray(data?.methods)
        ? data.methods.map((method: any) => ({
            method_code: method?.method_code,
            currency: method?.currency,
            entry_currency: method?.entry_currency,
            wallet_credit_currency: method?.wallet_credit_currency,
            payable_currency: method?.payable_currency,
            method: {
              name: method?.method?.name ?? method?.name,
            },
            provider: method?.provider,
            estimated_settlement: method?.estimated_settlement,
            min_amount: method?.min_amount,
            max_amount: method?.max_amount,
            fee_percent: method?.fee_percent ?? method?.processing_fee_percent ?? 0,
            fee_fixed: method?.fee_fixed ?? method?.processing_fee_fixed ?? 0,
          }))
        : [],
      image_path: data?.image_path ?? '',
      wallet: data?.wallet,
    }));
  },
  createAddMoney(
    payload: { amount: number | string; method_code: string; currency: string },
    options?: {
      intentIdempotencyKey?: string;
      confirmIdempotencyKey?: string;
      providerReference?: string;
    },
  ) {
    const amount = Number(payload.amount);
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const intentKey = options?.intentIdempotencyKey ?? `add-money-intent:${Date.now()}:${randomSuffix}`;
    const providerReference = options?.providerReference ?? `MOCK-${Date.now()}-${randomSuffix}`;
    return addMoneyApi
      .createWalletAddMoneyIntent(
        {
          method_code: payload.method_code,
          amount,
          currency: payload.currency,
        },
        intentKey,
      )
      .then((intentResponse) => {
        const checkoutType = String(intentResponse?.checkout?.type ?? '').toLowerCase();
        const requiresExternalSettlement =
          Boolean(intentResponse?.checkout?.required) && checkoutType !== 'mock-confirm';
        if (requiresExternalSettlement) {
          return intentResponse;
        }

        const intentId = intentResponse?.intent?.intent_id;
        if (!intentId) {
          throw new Error('Failed to create add money intent.');
        }
        const confirmKey = options?.confirmIdempotencyKey ?? `add-money-confirm:${intentId}`;
        return addMoneyApi.confirmWalletAddMoneyIntent(
          intentId,
          {
            provider_reference: providerReference,
          },
          confirmKey,
        );
      });
  },
  getWalletAddMoneyMethods(params?: { currency?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletAddMoneyMethods, { requiresAuth: true, params });
  },
};
