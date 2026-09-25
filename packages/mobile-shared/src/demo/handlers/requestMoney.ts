import { type DemoResult, type DemoRoutes, type RequestConfig, fail, nowIso, ok, toNumber } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.walletRequestMoneyHistory) return ok({ request_moneys: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.user.walletRequestMoneyReceivedHistory) {
    return ok({ requested_moneys: [], pagination: { total: 0 } });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.walletRequestMoneyCreate) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const request = {
      id: `request-${Date.now()}`,
      reference: `REQ-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
      recipient: payload.recipient,
      counterparty: {
        display_name: payload.recipient,
        identifier: payload.recipient,
      },
      amount,
      total_amount: amount,
      currency: String(payload.currency ?? 'USD').toUpperCase(),
      note: payload.note,
      status: 'PENDING',
      status_text: 'Pending',
      created_at: nowIso(),
      expires_at: nowIso(),
    };
    return ok({
      request,
      request_money: request,
    });
  }
  if (path.startsWith('/wallet/request-money/') && path.endsWith('/respond')) {
    const status = String(payload.action ?? '').toLowerCase() === 'approve' ? 'APPROVED' : 'REJECTED';
    const requestId = decodeURIComponent(path.split('/').slice(-2, -1)[0] ?? '');
    return ok({
      request_id: requestId,
      action: payload.action,
      status,
      request: {
        id: requestId,
        reference: requestId,
        amount: 0,
        total_amount: 0,
        currency: 'USD',
        status,
        status_text: status === 'APPROVED' ? 'Paid' : 'Declined',
        responded_at: nowIso(),
      },
    });
  }
  return undefined;
}

export const requestMoneyRoutes: DemoRoutes = { get, post };
