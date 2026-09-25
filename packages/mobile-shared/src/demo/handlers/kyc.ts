import { type DemoResult, type DemoRoutes, type RequestConfig, ok, state } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.kycDiditSession) {
    const kv = Number(state.user.kv ?? 0);
    const status = kv === 1 ? 'Approved' : kv === 2 ? 'In Review' : kv === 3 ? 'Declined' : 'Not Started';
    return ok({ kyc_status: status.toLowerCase(), didit: { status, can_retry: kv === 3 } });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.kycDiditSession) {
    // No camera in the demo: the check passes straight away.
    state.user = {
      ...state.user,
      kv: 1,
      profile_completeness: { ...(state.user as any).profile_completeness, next_step: 'ready' },
    };
    return ok({ session_id: 'demo-kyc-session', kyc_status: 'approved', didit: { status: 'Approved' } });
  }
  return undefined;
}

export const kycRoutes: DemoRoutes = { get, post };
