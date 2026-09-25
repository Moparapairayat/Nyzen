import { type DemoResult, type DemoRoutes, ok, state } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.qrCode) {
    const username = String(state.user.username ?? 'mopara');
    return ok({
      qr: { value: `nyzen://pay?to=${encodeURIComponent(username)}` },
      wallet: { id: `W-${username}`, display_name: state.user.name, phone: state.user.mobile },
    });
  }
  return undefined;
}

export const qrRoutes: DemoRoutes = { get };
