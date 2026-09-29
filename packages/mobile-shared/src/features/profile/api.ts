import { apiV2 } from '../../lib/api/client';
import { UI_ROUTES } from '../../lib/api/routes';
import {
  backendDelete,
  backendGet,
  backendPost,
  get,
  post,
  uploadForm,
  type UploadFile,
  type UploadOptions,
} from '../../lib/api/transport';

export type AvatarCrop = { x: number; y: number; size: number };

export type AppPreferencesPayload = {
  preferences?: Record<string, any>;
  wallet?: Record<string, any>;
  wallets?: any[];
  supported_currencies?: any[];
  active_currency?: string;
  total_balance?: number;
};

function toAppPreferences(payload: any): AppPreferencesPayload {
  return {
    preferences: payload?.preferences && typeof payload.preferences === 'object' ? payload.preferences : {},
    wallet: payload?.wallet && typeof payload.wallet === 'object' ? payload.wallet : undefined,
    wallets: Array.isArray(payload?.wallets) ? payload.wallets : [],
    supported_currencies: Array.isArray(payload?.supported_currencies) ? payload.supported_currencies : [],
    active_currency: typeof payload?.active_currency === 'string' ? payload.active_currency : undefined,
    total_balance: Number(payload?.total_balance ?? 0),
  };
}

export const profileApi = {
  getUserInfo() {
    // v2 endpoint (NestJS) so user app keeps working without Laravel.
    return get<{ user: any }>(UI_ROUTES.user.userInfo, undefined, apiV2);
  },
  submitProfile(payload: Record<string, any>) {
    // v2 endpoint (NestJS) so user app keeps working without Laravel.
    return post<{ user: any }>(UI_ROUTES.user.profileSetting, payload, apiV2);
  },
  /** `crop` is the square the user framed: x and y as fractions of the photo, size of its shorter side. */
  uploadProfileAvatar(file: UploadFile, options?: UploadOptions, crop?: AvatarCrop) {
    return uploadForm(
      apiV2,
      UI_ROUTES.user.profileAvatarUpload,
      'avatar',
      { uri: file.uri, name: file.name ?? `avatar-${Date.now()}.jpg`, type: file.type ?? 'image/jpeg' },
      options,
      crop ? { crop_x: crop.x.toFixed(5), crop_y: crop.y.toFixed(5), crop_size: crop.size.toFixed(5) } : undefined,
    );
  },
  /** Back to no photo; answers with the updated user. */
  removeProfileAvatar() {
    return backendDelete<{ user?: Record<string, any> }>(UI_ROUTES.user.profileAvatarUpload, { requiresAuth: true });
  },
  getActiveDevices() {
    return get<{ devices: any[]; current_device_id?: number | null }>(UI_ROUTES.user.activeDevices, undefined, apiV2);
  },
  revokeActiveDevice(id: string | number) {
    return post<Record<string, any>>(UI_ROUTES.user.revokeDevice(id), undefined, apiV2);
  },
  revokeAllActiveDevices() {
    return post<Record<string, any>>(UI_ROUTES.user.revokeAllDevices, undefined, apiV2);
  },
  getAppPreferences(): Promise<AppPreferencesPayload> {
    return backendGet<AppPreferencesPayload>(
      UI_ROUTES.user.appPreferences,
      { requiresAuth: true },
      toAppPreferences,
    ).then((data) => data ?? {});
  },
  updateAppPreferences(payload: {
    currency?: string;
    theme?: 'light' | 'dark' | 'system';
    language?: 'en' | 'bn';
    balance_hidden?: boolean;
    haptics_enabled?: boolean;
  }): Promise<AppPreferencesPayload> {
    return backendPost<AppPreferencesPayload>(
      UI_ROUTES.user.appPreferences,
      {
        requiresAuth: true,
        body: payload,
      },
      toAppPreferences,
    ).then((data) => data ?? {});
  },
  getPrivacySettings() {
    return get<{ settings?: Record<string, any> }>(UI_ROUTES.user.privacySettings, undefined, apiV2);
  },
  updatePrivacySettings(payload: {
    data_sharing_enabled?: boolean;
    analytics_enabled?: boolean;
    personalized_ads_enabled?: boolean;
  }) {
    return post<{ settings?: Record<string, any> }>(UI_ROUTES.user.privacySettings, payload, apiV2);
  },
  requestPrivacyDataExport() {
    return post<Record<string, any>>(UI_ROUTES.user.privacyDataExport, undefined, apiV2);
  },
  deleteAccount(payload: { pin: string; reason?: string; feedback?: string }) {
    return post<Record<string, any>>(UI_ROUTES.user.deleteAccount, payload, apiV2);
  },
  changePin(payload: { current_pin: string; pin: string; pin_confirmation?: string }) {
    return post<Record<string, any>>(
      UI_ROUTES.v2Auth.securityChangePin,
      {
        current_pin: payload.current_pin,
        new_pin: payload.pin,
      },
      apiV2,
    );
  },
  setTwoFactorSecurity(payload: { enabled: boolean }) {
    return post<{ two_factor_enabled: boolean }>(UI_ROUTES.v2Auth.securityTwoFactor, payload, apiV2);
  },
  getNotificationSettings() {
    return get<Record<string, any>>(UI_ROUTES.user.notificationSettings, undefined, apiV2);
  },
  updateNotificationSettings(payload: Record<string, any>) {
    return post<Record<string, any>>(UI_ROUTES.user.notificationSettings, payload, apiV2);
  },
};
