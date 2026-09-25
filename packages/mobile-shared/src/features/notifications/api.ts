import { apiV2 } from '../../lib/api/client';
import { UI_ROUTES } from '../../lib/api/routes';
import { get, post } from '../../lib/api/transport';

export const notificationsApi = {
  getNotifications(params?: {
    filter?: 'all' | 'unread' | 'read';
    category?: 'all' | 'transactions' | 'security' | 'offers' | 'system';
    limit?: number;
  }) {
    return get<{ notifications: any; meta?: Record<string, any> }>(UI_ROUTES.user.notifications, params, apiV2);
  },
  markNotificationRead(id: string | number) {
    return post<Record<string, any>>(UI_ROUTES.user.notificationsRead(id), undefined, apiV2);
  },
  markAllNotificationsRead() {
    return post<Record<string, any>>(UI_ROUTES.user.notificationsReadAll, undefined, apiV2);
  },
};
