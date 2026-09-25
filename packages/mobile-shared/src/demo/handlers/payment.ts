import {
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  fail,
  makeMockReference,
  nowIso,
  ok,
  pushTx,
  setWalletBalance,
  simpleReceipt,
  toNumber,
  walletBalance,
} from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.walletPaymentHistory) return ok({ make_payments: [], pagination: { total: 0 } });
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.walletPaymentCreate) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const discount = Math.max(0, toNumber(payload.coupon_discount, 0));
    const netAmount = Math.max(0, amount - discount);
    if (netAmount > walletBalance()) fail('Insufficient balance.', 422);
    const nextBalance = setWalletBalance(walletBalance() - netAmount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount,
      fee: 0,
      net_amount: netAmount,
      type: 'make_payment',
      status: 'success',
      created_at: nowIso(),
      note: payload.note,
      counterparty: { type: 'MERCHANT', name: String(payload.merchant ?? 'Merchant') },
      metadata: {
        coupon_code: payload.coupon_code,
        coupon_discount: discount,
        original_amount: payload.original_amount ?? amount,
      },
    });
    return ok({
      wallet: {
        payment: {
          payment_id: `payment-${Date.now()}`,
          amount,
          fee: 0,
          net_amount: netAmount,
          status: 'COMPLETED',
          created_at: tx.created_at,
          merchant: payload.merchant,
        },
        transaction: tx,
        new_balance: nextBalance,
      },
      receipt: simpleReceipt(tx.reference).receipt,
    });
  }
  return undefined;
}

export const paymentRoutes: DemoRoutes = { get, post };
