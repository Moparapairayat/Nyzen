import {
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  buildWalletSummary,
  fail,
  makeMockReference,
  nowIso,
  ok,
  pushTx,
  setWalletBalance,
  state,
  toNumber,
  walletBalance,
} from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.walletAddMoneyMethods) {
    return ok({
      methods: [
        {
          method_code: 'BKASH_PGW',
          currency: 'BDT',
          method: { name: 'bKash' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: 1,
          max_amount: 250000,
          fee_percent: 0,
          fee_fixed: 0,
        },
        {
          method_code: 'BKASH_PGW',
          currency: 'USD',
          method: { name: 'bKash' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: 1,
          max_amount: 2500,
          fee_percent: 0,
          fee_fixed: 0,
        },
        {
          method_code: 'BKASH_PGW',
          currency: 'EUR',
          method: { name: 'bKash' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: 1,
          max_amount: 2500,
          fee_percent: 0,
          fee_fixed: 0,
        },
        {
          method_code: 'BKASH_PGW',
          currency: 'GBP',
          method: { name: 'bKash' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: 1,
          max_amount: 2500,
          fee_percent: 0,
          fee_fixed: 0,
        },
        ...(['USD', 'EUR', 'GBP', 'BDT'] as const).map((currency) => ({
          method_code: 'CARD_GATEWAY',
          currency,
          method: { name: 'Card Payment' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: currency === 'BDT' ? 100 : 5,
          max_amount: currency === 'BDT' ? 250000 : 2500,
          fee_percent: 0,
          fee_fixed: 0,
        })),
      ].filter((method) => !params.currency || method.currency === String(params.currency).toUpperCase()),
      wallet: buildWalletSummary().wallet,
      image_path: '',
    });
  }
  if (path === UI_ROUTES.user.walletAddMoneyHistory) return ok({ histories: [], pagination: { total: 0 } });
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.walletAddMoneyIntent) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const methodCode = String(payload.method_code ?? 'CARD_GATEWAY')
      .trim()
      .toUpperCase();
    const requestedCurrency = String(payload.currency ?? 'USD')
      .trim()
      .toUpperCase();
    const methods = [
      { method_code: 'BKASH_PGW', currency: 'BDT', min_amount: 1, max_amount: 250000 },
      { method_code: 'BKASH_PGW', currency: 'USD', min_amount: 1, max_amount: 2500 },
      { method_code: 'BKASH_PGW', currency: 'EUR', min_amount: 1, max_amount: 2500 },
      { method_code: 'BKASH_PGW', currency: 'GBP', min_amount: 1, max_amount: 2500 },
      { method_code: 'CARD_GATEWAY', currency: 'USD', min_amount: 5, max_amount: 2500 },
      { method_code: 'CARD_GATEWAY', currency: 'EUR', min_amount: 5, max_amount: 2500 },
      { method_code: 'CARD_GATEWAY', currency: 'GBP', min_amount: 5, max_amount: 2500 },
      { method_code: 'CARD_GATEWAY', currency: 'BDT', min_amount: 100, max_amount: 250000 },
    ];
    const selectedMethod =
      methods.find((item) => item.method_code === methodCode && item.currency === requestedCurrency) ??
      methods.find((item) => item.method_code === methodCode);
    if (!selectedMethod) fail('Selected add money method is not available.', 422);
    const methodConfig = selectedMethod as (typeof methods)[number];
    if (amount < methodConfig.min_amount || amount > methodConfig.max_amount) {
      fail(
        `Amount must be between ${methodConfig.min_amount} and ${methodConfig.max_amount} ${methodConfig.currency}.`,
        422,
      );
    }
    const intentId = `intent-${state.nextIntent++}`;
    state.addMoneyIntents[intentId] = {
      amount,
      method_code: methodCode,
      currency: String(payload.currency ?? methodConfig.currency).toUpperCase(),
    };
    return ok({
      intent: {
        intent_id: intentId,
        status: 'PENDING',
        amount,
        method_code: state.addMoneyIntents[intentId].method_code,
        currency: state.addMoneyIntents[intentId].currency,
        created_at: nowIso(),
      },
      checkout: state.addMoneyIntents[intentId].checkout ?? { required: false, type: 'mock-confirm' },
    });
  }
  if (path.startsWith('/wallet/add-money/intent/') && !path.endsWith('/confirm')) {
    const parts = path.split('/').filter(Boolean);
    const intentId = decodeURIComponent(parts[parts.length - 1] ?? '');
    const intent = state.addMoneyIntents[intentId];
    if (!intent) fail('Add money intent not found.', 404);
    return ok({
      intent: {
        intent_id: intentId,
        status: intent.checkout ? 'PENDING' : 'PENDING',
        amount: intent.amount,
        currency: intent.currency,
        method_code: intent.method_code,
        created_at: nowIso(),
        expires_at: intent.checkout?.expires_at,
      },
      checkout: intent.checkout ?? { required: false, type: 'mock-confirm' },
    });
  }
  if (path.startsWith('/wallet/add-money/intent/') && path.endsWith('/confirm')) {
    const parts = path.split('/').filter(Boolean);
    const intentId = decodeURIComponent(parts[parts.length - 2] ?? '');
    const intent = state.addMoneyIntents[intentId];
    if (!intent) fail('Add money intent not found.', 404);
    const nextBalance = setWalletBalance(walletBalance() + intent.amount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'credit',
      amount: intent.amount,
      fee: 0,
      net_amount: intent.amount,
      type: 'add_money',
      status: 'success',
      created_at: nowIso(),
      note: payload.note ?? `Top up via ${intent.method_code}`,
      counterparty: { type: 'SYSTEM', name: intent.method_code },
    });
    delete state.addMoneyIntents[intentId];
    return ok({
      intent: { intent_id: intentId, status: 'CONFIRMED' },
      transaction: tx,
      new_balance: nextBalance,
      wallet: { new_balance: nextBalance },
    });
  }
  return undefined;
}

export const addMoneyRoutes: DemoRoutes = { get, post };
