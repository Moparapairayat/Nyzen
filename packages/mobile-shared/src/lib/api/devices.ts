import { apiV2 } from './client';
import { UI_ROUTES } from './routes';
import { post } from './transport';

export const devicesApi = {
  addDeviceToken(payload: { token: string; platform?: string }) {
    return post<Record<string, any>>(UI_ROUTES.user.addDeviceToken, payload, apiV2);
  },
};
