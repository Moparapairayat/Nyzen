import { type DemoResult, type DemoRoutes, type RequestConfig, ok } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.bankTransfer.account) return ok({ accounts: [] });
  if (path.startsWith('/bank-transfer/account-details/')) return ok({ account: {} });
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.bankTransfer.account)
    return ok({ account: { id: `bank-account-${Date.now()}`, status: 'OPEN' } });
  return undefined;
}

export const accountsRoutes: DemoRoutes = { get, post };
