import { type DemoResult, type DemoRoutes, ok, state } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.app.countries) {
    return ok({
      countries: [
        { id: 1, name: 'Bangladesh', code: 'BD', dial_code: '+880', mobile_number_digit: 11 },
        { id: 2, name: 'United States', code: 'US', dial_code: '+1', mobile_number_digit: 10 },
      ],
      selected_country_code: String(state.user.country_code ?? 'BD'),
    });
  }

  if (path === UI_ROUTES.app.generalSetting) return ok({ app_name: 'NyZen', currency: 'USD' });
  if (path === UI_ROUTES.app.policies) return ok({ policies: [] });
  if (path === UI_ROUTES.app.moduleSetting) return ok({ module_setting: { maintenance_mode: false } });

  return undefined;
}

export const appRoutes: DemoRoutes = { get };
