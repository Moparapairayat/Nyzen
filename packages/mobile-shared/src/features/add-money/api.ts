import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';

export type StableCoin = 'USDT' | 'USDC';

export type UsdtDeposit = {
  id: number;
  /** The coin that arrived. */
  coin?: StableCoin;
  amount: number;
  credited_amount: number;
  /** The balance it was added to: USDT, or USD one to one. */
  credited_currency?: 'USDT' | 'USD';
  status: 'credited' | 'checking' | 'rejected';
  tx_hash: string;
  /** The network it arrived on: TRC20, BEP20, SOL, ... */
  network?: string;
  transaction_ref?: string | null;
  /** Where the transfer can be looked up on the network's explorer. */
  explorer_url?: string | null;
  created_at?: string | null;
};

/** A network stablecoins can be sent on, as the server offers it. */
export type UsdtNetwork = {
  code: string;
  chain: string;
  name: string;
  label: string;
  standard: string;
  /** Networks of one family can share an address: tron, bsc, solana, evm. */
  family?: string;
  /** The coins that run on it. */
  coins?: StableCoin[];
};

export type UsdtDepositInfo = {
  address: string;
  /** The network this address is on. */
  network: string;
  network_label?: string;
  /** The coin this address takes. */
  coin?: StableCoin;
  /** Every coin that can be received. */
  coins?: Array<{ code: StableCoin; name: string; networks?: number }>;
  /** Every network the coin can be sent on, in the order to show them. */
  networks?: UsdtNetwork[];
  /** The balances this coin can go to: USDT to USDT or USD, USDC only to USD. */
  credit_options?: Array<'USDT' | 'USD'>;
  /** Whether USDT can be sent out too. */
  can_send?: boolean;
  /** The customer's address on each network already made, by network code. */
  addresses?: Record<string, string>;
  asset: string;
  credits_currency: string;
  min_deposit: number;
  review_above: number;
  fee_percent: number;
  fee_fixed?: number;
  /** The balance what arrives is added to: USDT, or USD one to one. */
  credit_currency?: 'USDT' | 'USD';
  deposits: UsdtDeposit[];
};

/** A network USDT can be sent out on, with what it costs extra there. */
export type UsdtSendNetwork = UsdtNetwork & { fee_extra?: number };

/** USDT sent out, as the app shows it. */
export type UsdtSend = {
  id: number;
  coin: 'USDT';
  network: string;
  network_name?: string;
  to_address: string;
  amount: number;
  fee: number;
  total: number;
  /** checking (a person is on it), sending (on chain), completed, or returned (paid back). */
  status: 'checking' | 'sending' | 'completed' | 'returned';
  tx_hash?: string | null;
  explorer_url?: string | null;
  transaction_ref?: string | null;
  created_at?: string | null;
  completed_at?: string | null;
};

export type UsdtSendInfo = {
  available: boolean;
  coin: 'USDT';
  balance: number;
  networks: UsdtSendNetwork[];
  fee_fixed: number;
  fee_percent: number;
  limits: { min: number; max: number; daily_max: number; sent_today: number; left_today: number };
  review_above: number;
  sends: UsdtSend[];
};

/** What sending this much costs on the network, as the server prices it. */
export const usdtSendFee = (info: Pick<UsdtSendInfo, 'fee_fixed' | 'fee_percent'>, network: UsdtSendNetwork | undefined, amount: number) =>
  Math.round((info.fee_fixed + (amount * info.fee_percent) / 100 + (network?.fee_extra ?? 0)) * 100) / 100;

export const addMoneyApi = {
  /** The customer's own address for a coin on a network, made on first use, and what has arrived. */
  getUsdtDeposit(network = 'TRC20', coin: StableCoin = 'USDT') {
    return backendGet<UsdtDepositInfo>(UI_ROUTES.user.usdtDeposit, { requiresAuth: true, params: { network, coin } });
  },
  /** Which balance USDT arriving from now on goes to: USDT, or USD one to one. */
  setUsdtCreditCurrency(currency: 'USDT' | 'USD', network = 'TRC20') {
    return backendPost<UsdtDepositInfo>(UI_ROUTES.user.usdtDepositCreditCurrency, {
      requiresAuth: true,
      body: { currency, network },
    });
  },
  /** Looks for a deposit now, rather than waiting for the network to tell us. */
  checkUsdtDeposit(network = 'TRC20', coin: StableCoin = 'USDT') {
    return backendPost<UsdtDepositInfo>(UI_ROUTES.user.usdtDepositCheck, { requiresAuth: true, body: { network, coin } });
  },
  /** What sending USDT out costs and allows, and the customer's recent sends. */
  getUsdtSend() {
    return backendGet<UsdtSendInfo>(UI_ROUTES.user.usdtSend, { requiresAuth: true });
  },
  /** Sends USDT to an address: the amount and fee leave the USDT balance now. */
  sendUsdt(payload: { network: string; address: string; amount: number; pin: string }, idempotencyKey?: string) {
    return backendPost<{ send: UsdtSend; balance: number }>(UI_ROUTES.user.usdtSend, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getUsdtSendStatus(id: number) {
    return backendGet<{ send: UsdtSend }>(UI_ROUTES.user.usdtSendStatus(id), { requiresAuth: true });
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
            networks: Array.isArray(method?.networks) ? method.networks : undefined,
            coins: Array.isArray(method?.coins) ? method.coins : undefined,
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
