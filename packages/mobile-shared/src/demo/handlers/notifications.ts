import { type DemoResult, type DemoRoutes, type RequestConfig, clone, nowIso, ok, state } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.notificationSettings) return ok(clone(state.notificationSettings));
  if (path === UI_ROUTES.user.notifications) return ok({ notifications: clone(state.notifications) });

  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.notificationSettings) {
    state.notificationSettings = { ...state.notificationSettings, ...payload };
    return ok(clone(state.notificationSettings));
  }
  if (path.startsWith('/push-notifications/read/')) {
    const id = String(path.split('/').pop() ?? '');
    state.notifications = state.notifications.map((item) =>
      String(item.id) === id ? { ...item, read_at: nowIso() } : item,
    );
    return ok({ ok: true });
  }
  if (path === UI_ROUTES.user.notificationsReadAll) {
    const readAt = nowIso();
    state.notifications = state.notifications.map((item) => ({ ...item, read_at: readAt }));
    return ok({ ok: true });
  }
  return undefined;
}

export const notificationsRoutes: DemoRoutes = { get, post };
