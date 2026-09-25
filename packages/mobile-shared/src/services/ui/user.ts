import { Platform } from 'react-native';
import { api, apiV2 } from './client';
import { UI_ROUTES } from './routes';
import { getAuthToken } from './sessionHolder';
import { bindIdempotencyKey } from './idempotency';
import { apiFetch } from '../demo/demoFetch';
import { ensureSuccess } from './helpers';
import type { ApiResponse, DashboardData, StatementPreferences, StatementResponse } from './types';
import { toAccountDetails } from './accountDetails';

async function get<T>(url: string, params?: Record<string, any>, client = api) {
  const { data } = await client.get<ApiResponse<T>>(url, params ? { params } : undefined);
  return ensureSuccess(data).data as T | undefined;
}

async function post<T>(url: string, payload?: Record<string, any>, client = api) {
  const { data } = await client.post<ApiResponse<T>>(url, payload);
  return ensureSuccess(data).data as T | undefined;
}

function getBackendDataBaseUrl() {
  const envBase = String(process.env.EXPO_PUBLIC_API_BASE_URL ?? process.env.EXPO_PUBLIC_API_URL ?? '').trim();
  if (envBase) return envBase.replace(/\/+$/, '');

  const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
  return `http://${host}:8000/api/v1`;
}

const backendDataBaseUrl = getBackendDataBaseUrl();
// The shipped user app must always talk to the real backend.

type AppPreferencesPayload = {
  preferences?: Record<string, any>;
  wallet?: Record<string, any>;
  wallets?: any[];
  supported_currencies?: any[];
  active_currency?: string;
  total_balance?: number;
};

function throwBackendError(statusCode: number, payload: any): never {
  const message =
    (typeof payload?.message === 'string' && payload.message.trim()) ||
    (Array.isArray(payload?.message) && typeof payload.message[0] === 'string' ? payload.message[0] : '') ||
    (payload?.errors && typeof payload.errors === 'object'
      ? String(Object.values(payload.errors).flat()[0] ?? '').trim()
      : '') ||
    `Request failed (${statusCode})`;

  const error = new Error(message) as Error & { response?: any };
  error.response = {
    status: statusCode,
    data: payload ?? {
      status: 'error',
      remark: 'error',
      message: [message],
    },
  };
  throw error;
}

function queryString(params?: Record<string, any>): string {
  if (!params || typeof params !== 'object') return '';

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.append(key, String(value));
  }

  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
}

async function backendGet<T>(
  path: string,
  options?: { params?: Record<string, any>; requiresAuth?: boolean },
  mapResponse?: (payload: any) => T,
): Promise<T> {
  const endpoint = `${backendDataBaseUrl}${path.startsWith('/') ? path : `/${path}`}${queryString(options?.params)}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (options?.requiresAuth ?? true) {
    const token = getAuthToken();
    if (!token) {
      throwBackendError(401, { message: 'Authentication required' });
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await apiFetch(endpoint, {
    method: 'GET',
    headers,
  });

  const raw = await response.text();
  let payload: any = {};
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = { message: raw };
    }
  }

  if (!response.ok) {
    throwBackendError(response.status, payload);
  }

  if (mapResponse) {
    return mapResponse(payload);
  }

  return payload as T;
}

async function backendPost<T>(
  path: string,
  options?: {
    body?: Record<string, any>;
    requiresAuth?: boolean;
    headers?: Record<string, string>;
  },
  mapResponse?: (payload: any) => T,
): Promise<T> {
  const endpoint = `${backendDataBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    ...(options?.headers ?? {}),
  };

  if (options?.requiresAuth ?? true) {
    const token = getAuthToken();
    if (!token) {
      throwBackendError(401, { message: 'Authentication required' });
    }
    headers.Authorization = `Bearer ${token}`;
  }

  bindIdempotencyKey(headers, options?.body ?? {});

  const response = await apiFetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(options?.body ?? {}),
  });

  const raw = await response.text();
  let payload: any = {};
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = { message: raw };
    }
  }

  if (!response.ok) {
    throwBackendError(response.status, payload);
  }

  if (mapResponse) {
    return mapResponse(payload);
  }

  return payload as T;
}

async function backendDelete<T>(
  path: string,
  options?: {
    requiresAuth?: boolean;
    headers?: Record<string, string>;
  },
  mapResponse?: (payload: any) => T,
): Promise<T> {
  const endpoint = `${backendDataBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(options?.headers ?? {}),
  };

  if (options?.requiresAuth ?? true) {
    const token = getAuthToken();
    if (!token) {
      throwBackendError(401, { message: 'Authentication required' });
    }
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await apiFetch(endpoint, {
    method: 'DELETE',
    headers,
  });

  const raw = await response.text();
  let payload: any = {};
  if (raw) {
    try {
      payload = JSON.parse(raw);
    } catch {
      payload = { message: raw };
    }
  }

  if (!response.ok) {
    throwBackendError(response.status, payload);
  }

  if (mapResponse) {
    return mapResponse(payload);
  }

  return payload as T;
}

export const userService = {
  getGeneralSettings() {
    return get<Record<string, any>>(UI_ROUTES.app.generalSetting, undefined, apiV2);
  },
  getPolicies() {
    return get<{ policies: any[] }>(UI_ROUTES.app.policies, undefined, apiV2);
  },
  getFaq() {
    return get<{ faq: any[] }>(UI_ROUTES.app.faq, undefined, apiV2);
  },
  getModuleSettings() {
    return get<{ module_setting: any }>(UI_ROUTES.app.moduleSetting, undefined, apiV2);
  },
  getDashboard() {
    return backendGet<DashboardData>(UI_ROUTES.user.dashboard, { requiresAuth: true }, (payload) => {
      const safe = payload && typeof payload === 'object' ? payload : {};
      const user = safe?.user && typeof safe.user === 'object' ? safe.user : {};

      return {
        user,
        kyc_data: safe?.kyc_data,
        home: safe?.home && typeof safe.home === 'object' ? safe.home : undefined,
        wallet: safe?.wallet && typeof safe.wallet === 'object' ? safe.wallet : undefined,
        wallets: Array.isArray(safe?.wallets) ? safe.wallets : [],
        supported_currencies: Array.isArray(safe?.supported_currencies) ? safe.supported_currencies : [],
        active_currency: typeof safe?.active_currency === 'string' ? safe.active_currency : undefined,
      } as DashboardData;
    });
  },
  startDiditKycSession(payload?: { force_new?: boolean }) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.kycDiditSession, {
      requiresAuth: true,
      body: payload ?? {},
    });
  },
  getDiditKycSessionStatus(params?: { refresh?: boolean }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.kycDiditSession, {
      requiresAuth: true,
      params: params?.refresh ? { refresh: 1 } : undefined,
    });
  },
  getMyQrCode(params?: { amount?: number | string; note?: string; currency?: string }) {
    const query: Record<string, any> = {};
    if (params?.currency) {
      query.currency = String(params.currency).trim().toUpperCase();
    }
    if (params?.amount !== undefined && params?.amount !== null && String(params.amount).trim() !== '') {
      query.amount = params.amount;
    }
    if (params?.note !== undefined && params?.note !== null && String(params.note).trim() !== '') {
      query.note = String(params.note).trim();
    }

    return backendGet<Record<string, any>>(
      UI_ROUTES.user.qrCode,
      {
        requiresAuth: true,
        params: Object.keys(query).length ? query : undefined,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  scanQrCode(payload: { code: string }) {
    return backendPost<Record<string, any>>(
      UI_ROUTES.user.qrCodeScan,
      {
        requiresAuth: true,
        body: payload,
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  downloadMyQrCode(payload?: { amount?: number | string; note?: string }) {
    const body: Record<string, any> = {};
    if (payload?.amount !== undefined && payload?.amount !== null && String(payload.amount).trim() !== '') {
      body.amount = payload.amount;
    }
    if (payload?.note !== undefined && payload?.note !== null && String(payload.note).trim() !== '') {
      body.note = String(payload.note).trim();
    }

    return backendPost<Record<string, any>>(
      UI_ROUTES.user.qrCodeDownload,
      {
        requiresAuth: true,
        body,
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  removeMyQrCode() {
    return backendPost<Record<string, any>>(
      UI_ROUTES.user.qrCodeRemove,
      {
        requiresAuth: true,
        body: {},
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  getUserInfo() {
    // v2 endpoint (NestJS) so user app keeps working without Laravel.
    return get<{ user: any }>(UI_ROUTES.user.userInfo, undefined, apiV2);
  },
  submitProfile(payload: Record<string, any>) {
    // v2 endpoint (NestJS) so user app keeps working without Laravel.
    return post<{ user: any }>(UI_ROUTES.user.profileSetting, payload, apiV2);
  },
  uploadProfileAvatar(
    file: { uri: string; name?: string; type?: string },
    options?: { onProgress?: (percent: number) => void; signal?: AbortSignal },
  ) {
    const formData = new FormData();
    formData.append('avatar', {
      uri: file.uri,
      name: file.name ?? `avatar-${Date.now()}.jpg`,
      type: file.type ?? 'image/jpeg',
    } as any);

    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.user.profileAvatarUpload, formData, {
        onUploadProgress: (event) => {
          if (!options?.onProgress) return;
          if (!event.total || event.total <= 0) {
            options.onProgress(0);
            return;
          }
          const percent = Math.max(0, Math.min(100, Math.round((event.loaded * 100) / event.total)));
          options.onProgress(percent);
        },
        signal: options?.signal,
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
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
    return backendGet<AppPreferencesPayload>(UI_ROUTES.user.appPreferences, { requiresAuth: true }, (payload) => ({
      preferences: payload?.preferences && typeof payload.preferences === 'object' ? payload.preferences : {},
      wallet: payload?.wallet && typeof payload.wallet === 'object' ? payload.wallet : undefined,
      wallets: Array.isArray(payload?.wallets) ? payload.wallets : [],
      supported_currencies: Array.isArray(payload?.supported_currencies) ? payload.supported_currencies : [],
      active_currency: typeof payload?.active_currency === 'string' ? payload.active_currency : undefined,
      total_balance: Number(payload?.total_balance ?? 0),
    })).then((data) => data ?? {});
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
      (response) => ({
        preferences: response?.preferences && typeof response.preferences === 'object' ? response.preferences : {},
        wallet: response?.wallet && typeof response.wallet === 'object' ? response.wallet : undefined,
        wallets: Array.isArray(response?.wallets) ? response.wallets : [],
        supported_currencies: Array.isArray(response?.supported_currencies) ? response.supported_currencies : [],
        active_currency: typeof response?.active_currency === 'string' ? response.active_currency : undefined,
        total_balance: Number(response?.total_balance ?? 0),
      }),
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
  getBenefitsCoupons(
    params?: Record<string, any>,
  ): Promise<{ coupons: any[]; meta?: Record<string, any>; recent_activity?: any[] }> {
    return backendGet<{ coupons: any[]; meta?: Record<string, any>; recent_activity?: any[] }>(
      UI_ROUTES.benefits.coupons,
      { requiresAuth: true, params },
    );
  },
  getBenefitCouponDetails(id: string | number) {
    return backendGet<Record<string, any>>(UI_ROUTES.benefits.couponDetails(id), { requiresAuth: true });
  },
  saveBenefitCoupon(id: string | number) {
    return backendPost<Record<string, any>>(UI_ROUTES.benefits.couponSave(id), {
      requiresAuth: true,
      body: {},
    });
  },
  unsaveBenefitCoupon(id: string | number) {
    return backendDelete<Record<string, any>>(UI_ROUTES.benefits.couponSave(id), { requiresAuth: true });
  },
  applyBenefitCoupon(
    couponId: string,
    payload?: { amount?: number; merchant?: string; note?: string; preview?: boolean },
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.benefits.couponApply(couponId), {
      requiresAuth: true,
      body: payload ?? {},
    });
  },
  getRewardsOverview() {
    return get<Record<string, any>>(UI_ROUTES.benefits.rewardsOverview, undefined, apiV2);
  },
  getRewardsHistory() {
    return get<Record<string, any>>(UI_ROUTES.benefits.rewardsHistory, undefined, apiV2);
  },
  getRewardsRedeemCatalog() {
    return get<Record<string, any>>(UI_ROUTES.benefits.rewardsRedeem, undefined, apiV2);
  },
  redeemRewardsPoints(
    payload: { points: number; option_id?: string; option_title?: string; note?: string },
    idempotencyKey?: string,
  ) {
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.benefits.rewardsRedeemSubmit, payload, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getRewardsEarnData() {
    return get<Record<string, any>>(UI_ROUTES.benefits.rewardsEarn, undefined, apiV2);
  },
  getNotificationSettings() {
    return get<Record<string, any>>(UI_ROUTES.user.notificationSettings, undefined, apiV2);
  },
  updateNotificationSettings(payload: Record<string, any>) {
    return post<Record<string, any>>(UI_ROUTES.user.notificationSettings, payload, apiV2);
  },
  addDeviceToken(payload: { token: string; platform?: string }) {
    return post<Record<string, any>>(UI_ROUTES.user.addDeviceToken, payload, apiV2);
  },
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
  getTransactions(params?: { search?: string; type?: string; remark?: string }) {
    const queryType =
      params?.type?.toUpperCase() === 'DEBIT' || params?.type?.toUpperCase() === 'CREDIT' ? undefined : params?.type;
    return userService
      .getWalletTransactions({
        page: 1,
        limit: 200,
        type: queryType,
      })
      .then((data) => {
        const rows = Array.isArray(data?.transactions) ? data.transactions : [];
        const term = String(params?.search ?? '')
          .trim()
          .toLowerCase();
        const mapped = rows
          .map((row: any) => {
            const amount = Number(row.amount ?? row.net_amount ?? 0);
            const isDebit = String(row.direction ?? '').toLowerCase() === 'debit';
            const remark =
              String(row.type ?? '')
                .trim()
                .toLowerCase() || 'transaction';
            const metadata =
              row?.metadata && typeof row.metadata === 'object' && !Array.isArray(row.metadata)
                ? (row.metadata as Record<string, any>)
                : {};
            const couponCode = String(
              row?.coupon?.coupon_code ?? metadata.coupon_code ?? row?.coupon_code ?? '',
            ).trim();
            const couponDiscount = Number(
              row?.coupon?.coupon_discount ?? metadata.coupon_discount ?? row?.coupon_discount ?? 0,
            );
            const couponSummary =
              couponCode && Number.isFinite(couponDiscount) && couponDiscount > 0
                ? `Coupon ${couponCode} (-${couponDiscount})`
                : couponCode
                  ? `Coupon ${couponCode}`
                  : '';
            return {
              trx: row.reference ?? undefined,
              trx_type: isDebit ? '-' : '+',
              amount: Math.abs(amount),
              charge: row.fee ?? 0,
              total_amount: row?.coupon?.original_amount ?? metadata.original_amount ?? row.original_amount ?? amount,
              final_amount: row.net_amount ?? amount,
              remark,
              details:
                row.counterparty?.name ??
                row.counterparty?.username ??
                row.counterparty?.mobile ??
                couponSummary ??
                row.note ??
                '',
              status: row.status ?? undefined,
              status_text: row.status ?? undefined,
              created_at: row.created_at ?? row.posted_at ?? undefined,
              note:
                couponSummary && row.note ? `${row.note} | ${couponSummary}` : couponSummary || row.note || undefined,
              reference: row.reference ?? undefined,
              other_data: {
                title: row.type ?? 'Transaction',
                subtitle: row.note ?? row.status ?? undefined,
                note:
                  couponSummary && row.note ? `${row.note} | ${couponSummary}` : couponSummary || row.note || undefined,
                message: couponSummary || undefined,
              },
            };
          })
          .filter((item) => {
            if (params?.type?.toUpperCase() === 'DEBIT' && item.trx_type !== '-') return false;
            if (params?.type?.toUpperCase() === 'CREDIT' && item.trx_type !== '+') return false;
            if (params?.remark && item.remark !== params.remark) return false;
            if (!term) return true;
            const haystack = [item.trx, item.remark, item.details, item.reference, item.status_text]
              .filter(Boolean)
              .join(' ')
              .toLowerCase();
            return haystack.includes(term);
          });

        return {
          transactions: mapped,
          remarks: Array.from(new Set(mapped.map((item) => item.remark).filter(Boolean))),
        };
      });
  },
  getWalletSummary() {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletSummary, { requiresAuth: true }, (payload) => {
      const wallet = payload?.wallet && typeof payload.wallet === 'object' ? payload.wallet : {};
      const balance = Number(wallet.available_balance ?? wallet.balance ?? 0);

      return {
        wallet: {
          available_balance: Number.isFinite(balance) ? balance : 0,
          current_balance: Number.isFinite(Number(wallet.current_balance))
            ? Number(wallet.current_balance)
            : Number.isFinite(balance)
              ? balance
              : 0,
          ledger_balance: Number.isFinite(Number(wallet.ledger_balance))
            ? Number(wallet.ledger_balance)
            : Number.isFinite(balance)
              ? balance
              : 0,
          currency: String(wallet.currency ?? 'USD').toUpperCase(),
          status: String(wallet.status ?? 'active'),
        },
        wallets: Array.isArray(payload?.wallets) ? payload.wallets : [],
        supported_currencies: Array.isArray(payload?.supported_currencies) ? payload.supported_currencies : [],
        active_currency: String(payload?.active_currency ?? wallet.currency ?? 'USD').toUpperCase(),
        total_balance: Number(payload?.total_balance ?? balance ?? 0),
      };
    });
  },
  getWalletTransactions(params?: {
    page?: number;
    limit?: number;
    type?: string;
    category?: string;
    direction?: string;
    status?: string;
    currency?: string;
    display_currency?: string;
    order?: string;
    search?: string;
    /** Inclusive dates, YYYY-MM-DD. */
    from?: string;
    to?: string;
  }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransactions, {
      requiresAuth: true,
      params,
    });
  },
  getWalletTransactionDetails(reference: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransactionDetails(reference), { requiresAuth: true });
  },
  getWalletTransactionStatus(reference: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransactionStatus(reference), { requiresAuth: true });
  },
  getWalletTransactionReceipt(reference: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransactionReceipt(reference), { requiresAuth: true });
  },
  resolveWalletRecipient(identifier: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRecipientResolve, {
      requiresAuth: true,
      params: { identifier },
    });
  },
  getWalletRecentRecipients(params?: { limit?: number }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRecipientRecent, {
      requiresAuth: true,
      params,
    });
  },
  getWalletFavoriteRecipients(params?: { limit?: number }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRecipientFavorites, {
      requiresAuth: true,
      params,
    });
  },
  setWalletRecipientFavorite(payload: { recipient: string; favorite: boolean; alias?: string; is_trusted?: boolean }) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletRecipientFavorite, {
      requiresAuth: true,
      body: payload,
    });
  },
  getWalletTransferPreview(params: { recipient: string; amount: number; currency?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransferPreview, {
      requiresAuth: true,
      params,
    });
  },
  getWalletTransferHistory(params?: { page?: number; limit?: number; status?: string; currency?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletTransferHistory, {
      requiresAuth: true,
      params,
    });
  },
  walletTransfer(
    payload: {
      recipient: string;
      amount: number;
      pin: string;
      note?: string;
      currency?: string;
      safety_confirmed?: boolean;
      biometric_confirmed?: boolean;
    },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletTransfer, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  /** The payment links you have made, newest first. */
  getPaymentLinks(params?: { status?: string; page?: number }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.paymentLinks, { requiresAuth: true, params });
  },
  /** One payment link with the payments made through it. */
  getPaymentLink(id: string) {
    return backendGet<Record<string, any>>(`${UI_ROUTES.user.paymentLinks}/${encodeURIComponent(id)}`, {
      requiresAuth: true,
    });
  },
  /** A shareable link anyone can pay through, in the app or on the web. */
  createPaymentLink(body: {
    amount?: number;
    currency: string;
    note: string;
    reusable: boolean;
    expires_in_days?: number;
  }) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.paymentLinks, { requiresAuth: true, body });
  },
  /** What a payment link asks for, seen by the person paying it. */
  getPayLink(slug: string) {
    return backendGet<Record<string, any>>(`${UI_ROUTES.user.payLinks}/${encodeURIComponent(slug)}`, {
      requiresAuth: true,
    });
  },
  /** Pays a payment link from your wallet. */
  payPayLink(slug: string, body: { amount?: number; pin: string }, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(`${UI_ROUTES.user.payLinks}/${encodeURIComponent(slug)}/pay`, {
      requiresAuth: true,
      body,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  /** Stops a payment link from taking any more payments. */
  deactivatePaymentLink(id: string) {
    return backendPost<Record<string, any>>(`${UI_ROUTES.user.paymentLinks}/${encodeURIComponent(id)}/deactivate`, {
      requiresAuth: true,
      body: {},
    });
  },
  /** Everyone who has paid into a currency's account details, with their totals and latest payments. */
  getAccountPayers(currency: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.accountPayers, { requiresAuth: true, params: { currency } });
  },
  /**
   * The bank details that let others pay into a currency balance. They are the user's NyZen bank
   * account in that currency; a currency with no bank account product reads as "unsupported".
   */
  getAccountDetails(currency: string) {
    const code = currency.toUpperCase();
    return userService
      .getBankAccountDetails(code)
      .then((data) => toAccountDetails(code, data))
      .catch((error: any) => {
        if (Number(error?.status) === 404) return toAccountDetails(code, null);
        throw error;
      });
  },
  /** Opens the bank account behind a currency's account details; the setup fee is taken from the balance. */
  requestAccountDetails(
    currency: string,
    extra?: { purpose?: string; monthly_volume?: string; confirmed?: boolean; full_name?: string; address?: string },
  ) {
    const { confirmed: _confirmed, ...rest } = extra ?? {};
    return userService
      .openBankAccount({ currency: currency.toUpperCase(), ...rest })
      .then((data) => toAccountDetails(currency.toUpperCase(), { ...data, supported_account: {} }));
  },
  /** Indicative rates from one currency to the others, spread included. */
  getFxRates(params?: { base?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.fxRates, { requiresAuth: true, params });
  },
  /** A short-lived quote: the exact amounts a conversion would move. */
  createConvertQuote(payload: { from_currency: string; to_currency: string; amount: string }) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletConvertQuote, {
      requiresAuth: true,
      body: payload,
    });
  },
  /** Convert at a quote. Retrying with the same quote never converts twice. */
  convertCurrency(payload: { quote_id: string }, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletConvert, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  walletDevFund(payload: { amount: number; note?: string }, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletDevFund, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getWalletAddMoneyMethods(params?: { currency?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletAddMoneyMethods, { requiresAuth: true, params });
  },
  createWalletAddMoneyIntent(
    payload: { method_code: string; amount: number; currency?: string; note?: string },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletAddMoneyIntent, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  confirmWalletAddMoneyIntent(
    intentId: string,
    payload?: { provider_reference?: string; note?: string },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletAddMoneyConfirm(intentId), {
      requiresAuth: true,
      body: payload ?? {},
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getWalletAddMoneyIntentStatus(intentId: string) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletAddMoneyIntentStatus(intentId), {
      requiresAuth: true,
    });
  },
  getWalletAddMoneyHistory(params?: { page?: number; limit?: number; status?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletAddMoneyHistory, {
      requiresAuth: true,
      params,
    });
  },
  createWalletPayment(
    payload: {
      merchant: string;
      amount: number;
      pin: string;
      reference?: string;
      note?: string;
      offer_id?: string;
      currency?: string;
      coupon_id?: string;
      coupon_code?: string;
    },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletPaymentCreate, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getWalletPaymentHistory(params?: { page?: number; limit?: number; status?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletPaymentHistory, {
      requiresAuth: true,
      params,
    });
  },
  createWalletBillPay(
    payload: {
      category: string;
      biller_id?: string;
      biller: string;
      account_number: string;
      amount: number;
      pin: string;
      billing_month?: string;
      customer_name?: string;
      note?: string;
      currency?: string;
    },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletBillPayCreate, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  /** Removes saved billers; answers with the ones left. */
  deleteSavedBillers(ids: number[]) {
    return backendPost<{ deleted: number; saved_billers: any[] }>(UI_ROUTES.user.walletBillPaySavedDelete, {
      requiresAuth: true,
      body: { ids },
    });
  },
  getWalletBillPayCreate() {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletBillPayCreate, {
      requiresAuth: true,
    });
  },
  getWalletBillPayPreview(params: {
    category: string;
    biller_id?: string;
    biller?: string;
    account_number: string;
    amount: number;
    billing_month?: string;
    customer_name?: string;
    currency?: string;
  }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletBillPayPreview, {
      requiresAuth: true,
      params,
    });
  },
  getWalletBillPayHistory(params?: { page?: number; limit?: number; status?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletBillPayHistory, {
      requiresAuth: true,
      params,
    });
  },
  getAirtimeCountries() {
    return get<Record<string, any>>(UI_ROUTES.airtime.countries, undefined, apiV2);
  },
  getAirtimeOperatorsByCountry(countryCode: string) {
    return get<Record<string, any>>(UI_ROUTES.airtime.operatorsByCountry(countryCode), undefined, apiV2);
  },
  detectAirtimeOperator(payload: { country_code: string; phone_number: string; calling_code?: string }) {
    return get<Record<string, any>>(UI_ROUTES.airtime.detectOperator, payload, apiV2);
  },
  verifyAirtimeReceipt(tx: string, verificationHash: string) {
    return get<Record<string, any>>(UI_ROUTES.airtime.verifyReceipt(tx, verificationHash), undefined, apiV2);
  },
  createAirtimeTopup(
    payload: {
      country_code: string;
      phone_number: string;
      operator_id: number;
      operator_name?: string;
      amount: number;
      pin: string;
      note?: string;
      custom_identifier?: string;
    },
    idempotencyKey?: string,
  ) {
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.airtime.store, payload, {
        headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  createWalletRequestMoney(
    payload: { recipient: string; amount: number; note?: string; expiry_minutes?: number; currency?: string },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletRequestMoneyCreate, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getWalletRequestMoneyHistory(params?: { page?: number; limit?: number; status?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRequestMoneyHistory, {
      requiresAuth: true,
      params,
    });
  },
  getWalletRequestMoneyReceivedHistory(params?: { page?: number; limit?: number; status?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.user.walletRequestMoneyReceivedHistory, {
      requiresAuth: true,
      params,
    });
  },
  respondWalletRequestMoney(
    requestId: string,
    payload: { action: 'approve' | 'reject'; pin?: string; note?: string },
    idempotencyKey?: string,
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.user.walletRequestMoneyRespond(requestId), {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  getStatements(params: {
    period?: 'monthly' | 'custom';
    month?: number;
    year?: number;
    from?: string;
    to?: string;
    direction?: 'all' | 'credit' | 'debit';
    category?: 'all' | 'wallet' | 'payments' | 'banking' | 'growth';
    status?: 'all' | 'pending' | 'completed' | 'failed';
    search?: string;
    order?: 'latest' | 'oldest';
    display_currency?: string;
    page?: number;
    limit?: number;
  }) {
    return backendGet<StatementResponse>(
      UI_ROUTES.user.statements,
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  getStatementPreferences() {
    return backendGet<{ preferences?: StatementPreferences }>(
      UI_ROUTES.user.statementPreferences,
      {
        requiresAuth: true,
      },
      (payload) => ({
        preferences: payload?.preferences && typeof payload.preferences === 'object' ? payload.preferences : {},
      }),
    );
  },
  updateStatementPreferences(payload: { statement_email?: string; statement_auto_send?: boolean }) {
    return backendPost<{ preferences?: StatementPreferences }>(
      UI_ROUTES.user.statementPreferences,
      {
        requiresAuth: true,
        body: payload,
      },
      (response) => ({
        preferences: response?.preferences && typeof response.preferences === 'object' ? response.preferences : {},
      }),
    );
  },
  emailStatement(payload: {
    email?: string;
    period?: 'monthly' | 'custom';
    month?: number;
    year?: number;
    from?: string;
    to?: string;
    direction?: 'all' | 'credit' | 'debit';
    category?: 'all' | 'wallet' | 'payments' | 'banking' | 'growth';
    status?: 'all' | 'pending' | 'completed' | 'failed';
    search?: string;
    order?: 'latest' | 'oldest';
    display_currency?: string;
  }) {
    return backendPost<Record<string, any>>(
      UI_ROUTES.user.statementEmail,
      {
        requiresAuth: true,
        body: payload,
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  getAddMoneyMethods(params?: { currency?: string }) {
    return userService.getWalletAddMoneyMethods(params).then((data) => ({
      methods: Array.isArray(data?.methods)
        ? data.methods.map((method: any) => ({
            method_code: method?.method_code,
            currency: method?.currency,
            entry_currency: method?.entry_currency,
            wallet_credit_currency: method?.wallet_credit_currency,
            payable_currency: method?.payable_currency,
            method: {
              name: method?.method?.name ?? method?.name,
            },
            provider: method?.provider,
            estimated_settlement: method?.estimated_settlement,
            min_amount: method?.min_amount,
            max_amount: method?.max_amount,
            fee_percent: method?.fee_percent ?? method?.processing_fee_percent ?? 0,
            fee_fixed: method?.fee_fixed ?? method?.processing_fee_fixed ?? 0,
          }))
        : [],
      image_path: data?.image_path ?? '',
      wallet: data?.wallet,
    }));
  },
  createAddMoney(
    payload: { amount: number | string; method_code: string; currency: string },
    options?: {
      intentIdempotencyKey?: string;
      confirmIdempotencyKey?: string;
      providerReference?: string;
    },
  ) {
    const amount = Number(payload.amount);
    const randomSuffix = Math.random().toString(36).slice(2, 8);
    const intentKey = options?.intentIdempotencyKey ?? `add-money-intent:${Date.now()}:${randomSuffix}`;
    const providerReference = options?.providerReference ?? `MOCK-${Date.now()}-${randomSuffix}`;
    return userService
      .createWalletAddMoneyIntent(
        {
          method_code: payload.method_code,
          amount,
          currency: payload.currency,
        },
        intentKey,
      )
      .then((intentResponse) => {
        const checkoutType = String(intentResponse?.checkout?.type ?? '').toLowerCase();
        const requiresExternalSettlement =
          Boolean(intentResponse?.checkout?.required) && checkoutType !== 'mock-confirm';
        if (requiresExternalSettlement) {
          return intentResponse;
        }

        const intentId = intentResponse?.intent?.intent_id;
        if (!intentId) {
          throw new Error('Failed to create add money intent.');
        }
        const confirmKey = options?.confirmIdempotencyKey ?? `add-money-confirm:${intentId}`;
        return userService.confirmWalletAddMoneyIntent(
          intentId,
          {
            provider_reference: providerReference,
          },
          confirmKey,
        );
      });
  },
  getAddMoneyHistory(params?: { search?: string }) {
    return userService.getWalletAddMoneyHistory({ page: 1, limit: 100 });
  },
  getSendMoneyHistory() {
    return userService.getWalletTransferHistory({ page: 1, limit: 100 }).then((data) => ({
      send_moneys: Array.isArray(data?.send_moneys) ? data.send_moneys : [],
      pagination: data?.pagination,
    }));
  },
  getRequestMoneyHistory() {
    return userService.getWalletRequestMoneyHistory({ page: 1, limit: 100 }).then((data) => ({
      request_moneys: data?.request_moneys ?? [],
      pagination: data?.pagination,
    }));
  },
  getReceivedRequestHistory() {
    return userService.getWalletRequestMoneyReceivedHistory({ page: 1, limit: 100 }).then((data) => ({
      requested_moneys: data?.requested_moneys ?? [],
      pagination: data?.pagination,
    }));
  },
  getPaymentHistory() {
    return userService.getWalletPaymentHistory({ page: 1, limit: 100 }).then((data) => ({
      make_payments: data?.make_payments ?? [],
      pagination: data?.pagination,
    }));
  },
  getBillPayHistory() {
    return userService.getWalletBillPayHistory({ page: 1, limit: 100 }).then((data) => ({
      utility_bills: data?.utility_bills ?? [],
      pagination: data?.pagination,
    }));
  },
  getMicrofinanceHistory() {
    return get<{ micro_finances: any }>(UI_ROUTES.microfinance.history, undefined, apiV2);
  },
  getMicrofinanceCatalog() {
    return get<Record<string, any>>(UI_ROUTES.microfinance.create, undefined, apiV2);
  },
  getMicrofinancePreview(params: {
    provider_id?: string;
    provider_name?: string;
    payment_type: string;
    member_id: string;
    member_name: string;
    mobile_number: string;
    national_id?: string;
    branch_name?: string;
    amount: number;
    currency?: string;
  }) {
    return get<Record<string, any>>(UI_ROUTES.microfinance.preview, params, apiV2);
  },
  createMicrofinance(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `microfinance:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.microfinance.store, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getMicrofinanceDetails(id: string | number) {
    return get<Record<string, any>>(UI_ROUTES.microfinance.details(id), undefined, apiV2);
  },
  getMfsCatalog() {
    return get<Record<string, any>>(UI_ROUTES.mfs.create, undefined, apiV2);
  },
  getMfsPreview(params: {
    provider_id?: string;
    provider_name?: string;
    service_type: string;
    wallet_type: string;
    account_number: string;
    recipient_name?: string;
    purpose: string;
    amount: number;
    currency?: string;
  }) {
    return get<Record<string, any>>(UI_ROUTES.mfs.preview, params, apiV2);
  },
  createMfs(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `mfs:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.mfs.store, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getMfsHistory(params?: { page?: number; limit?: number; status?: string }) {
    return get<Record<string, any>>(UI_ROUTES.mfs.history, params, apiV2);
  },
  getMfsDetails(id: string | number) {
    return get<Record<string, any>>(UI_ROUTES.mfs.details(id), undefined, apiV2);
  },
  getEducationFeeHistory() {
    return get<{ education_fees: any[]; pagination?: any }>(
      UI_ROUTES.education.history,
      { page: 1, limit: 100 },
      apiV2,
    );
  },
  getEducationFeeCatalog() {
    return get<Record<string, any>>(UI_ROUTES.education.create, undefined, apiV2);
  },
  getEducationFeePreview(params: {
    institution_id?: string;
    institution_name?: string;
    fee_type: string;
    student_id: string;
    student_name?: string;
    program?: string;
    academic_session?: string;
    amount: number;
    currency?: string;
  }) {
    return get<Record<string, any>>(UI_ROUTES.education.preview, params, apiV2);
  },
  createEducationFee(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `education-fee:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.education.store, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getEducationFeeDetails(id: string | number) {
    return get<Record<string, any>>(UI_ROUTES.education.details(id), undefined, apiV2);
  },
  getAirtimeHistory() {
    return get<Record<string, any>>(UI_ROUTES.airtime.history, { page: 1, limit: 100 }, apiV2);
  },
  getDonationCatalog() {
    return get<Record<string, any>>(UI_ROUTES.donation.create, undefined, apiV2);
  },
  getDonationPreview(params: {
    campaign_id?: string;
    campaign_name?: string;
    cause: string;
    donor_name?: string;
    donor_email?: string;
    amount: number;
    currency?: string;
    note?: string;
  }) {
    return get<Record<string, any>>(UI_ROUTES.donation.preview, params, apiV2);
  },
  createDonation(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `donation:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.donation.store, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getDonationHistory() {
    return get<{ donations: any[]; summary?: Record<string, any> }>(UI_ROUTES.donation.history, undefined, apiV2);
  },
  getDonationDetails(id: string | number) {
    return get<Record<string, any>>(UI_ROUTES.donation.details(id), undefined, apiV2);
  },
  getRemittanceCatalog() {
    return backendGet<Record<string, any>>(UI_ROUTES.remittance.create, { requiresAuth: true }, (payload) =>
      payload && typeof payload === 'object' ? payload : {},
    );
  },
  getRemittancePreview(params: Record<string, any>) {
    return backendGet<Record<string, any>>(
      UI_ROUTES.remittance.preview,
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  createRemittance(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `remittance:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return backendPost<Record<string, any>>(
      UI_ROUTES.remittance.store,
      {
        requiresAuth: true,
        body: payload,
        headers: { 'Idempotency-Key': key },
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  getRemittanceHistory() {
    return backendGet<{ remittances: any }>(UI_ROUTES.remittance.history, { requiresAuth: true }, (payload) =>
      payload && typeof payload === 'object' ? payload : { remittances: [] },
    );
  },
  getRemittanceDetails(id: string | number) {
    return backendGet<Record<string, any>>(UI_ROUTES.remittance.details(id), { requiresAuth: true }, (payload) =>
      payload && typeof payload === 'object' ? payload : {},
    );
  },
  getRemittanceBeneficiaries(params?: { q?: string; limit?: number }) {
    return backendGet<Record<string, any>>(
      UI_ROUTES.remittance.beneficiaries,
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : { beneficiaries: [] }),
    );
  },
  saveRemittanceBeneficiary(payload: Record<string, any>) {
    return backendPost<Record<string, any>>(
      UI_ROUTES.remittance.beneficiaries,
      {
        requiresAuth: true,
        body: payload,
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  updateRemittanceBeneficiary(id: string | number, payload: Record<string, any>) {
    return backendPost<Record<string, any>>(
      UI_ROUTES.remittance.beneficiaryUpdate(id),
      {
        requiresAuth: true,
        body: payload,
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  deleteRemittanceBeneficiary(id: string | number) {
    return backendDelete<Record<string, any>>(
      UI_ROUTES.remittance.beneficiaryDetails(id),
      {
        requiresAuth: true,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : { ok: true }),
    );
  },
  getLoanEligibility() {
    return get<Record<string, any>>(UI_ROUTES.loan.eligibility, undefined, apiV2);
  },
  getLoanOffers() {
    return get<Record<string, any>>(UI_ROUTES.loan.offers, undefined, apiV2);
  },
  applyLoan(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `loan:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.loan.apply, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  repayLoan(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `loan-repayment:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.loan.repay, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getLoanHistory(params?: { page?: number; limit?: number; status?: string }) {
    return get<Record<string, any>>(UI_ROUTES.loan.history, params, apiV2);
  },
  getLoanDetails(id: string | number) {
    return get<Record<string, any>>(UI_ROUTES.loan.details(id), undefined, apiV2);
  },
  getSavingsCatalog() {
    return get<Record<string, any>>(UI_ROUTES.savings.create, undefined, apiV2);
  },
  getSavingsCalculate(payload: Record<string, any>) {
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.savings.calculate, payload)
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getSavingsPreview(payload: Record<string, any>) {
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.savings.preview, payload)
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  createSavingsPlan(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `savings:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.savings.store, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getSavingsDuePreview(payload: Record<string, any>) {
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.savings.duePreview, payload)
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  paySavingsDue(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `savings-due:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.savings.payDue, payload, {
        headers: { 'Idempotency-Key': key },
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  getSavingsHistory(params?: { page?: number; limit?: number; status?: string }) {
    return get<Record<string, any>>(UI_ROUTES.savings.history, params, apiV2);
  },
  getSavingsDetails(id: string | number) {
    return get<Record<string, any>>(UI_ROUTES.savings.details(id), undefined, apiV2);
  },
  getBankTransferCreate() {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.create, { requiresAuth: true });
  },
  getBankTransferPreview(params: Record<string, any>) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.preview, {
      requiresAuth: true,
      params,
    });
  },
  createBankTransfer(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `bank-transfer:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.store, {
      requiresAuth: true,
      body: payload,
      headers: { 'Idempotency-Key': key },
    });
  },
  getBankTransferHistory(params?: { page?: number; limit?: number; status?: string; search?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.history, {
      requiresAuth: true,
      params,
    });
  },
  getBankTransferDetails(id: string | number) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.details(id), { requiresAuth: true });
  },
  getBankAccounts() {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.account, { requiresAuth: true });
  },
  getBankAccountDetails(id: string | number) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.accountDetails(id), { requiresAuth: true });
  },
  openBankAccount(payload: Record<string, any>) {
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.account, {
      requiresAuth: true,
      body: payload,
    });
  },
  setDefaultBankAccount(id: string | number) {
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.defaultAccount(id), {
      requiresAuth: true,
      body: {},
    });
  },
  payDueBankAccount(id: string | number) {
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.payDueAccount(id), {
      requiresAuth: true,
      body: {},
    });
  },
  getBankTransferBeneficiaries(params?: { search?: string; limit?: number }) {
    return backendGet<Record<string, any>>(UI_ROUTES.bankTransfer.beneficiaries, {
      requiresAuth: true,
      params,
    });
  },
  createBankTransferBeneficiary(payload: Record<string, any>) {
    return backendPost<Record<string, any>>(UI_ROUTES.bankTransfer.beneficiaries, {
      requiresAuth: true,
      body: payload,
    });
  },
  deleteBankTransferBeneficiary(id: string | number) {
    return backendDelete<Record<string, any>>(UI_ROUTES.bankTransfer.beneficiaryDetails(id), { requiresAuth: true });
  },
  getGiftCardHistory(params?: { page?: number; limit?: number; status?: string; search?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.giftCard.history, {
      requiresAuth: true,
      params,
    });
  },
  getSupportTickets() {
    return get<{ tickets: any[]; pagination?: any }>(UI_ROUTES.tickets.list, undefined, apiV2);
  },
  getSupportTicketDetails(id: string | number) {
    return get<{ ticket: any; replies: any[] }>(UI_ROUTES.tickets.view(id), undefined, apiV2);
  },
  createSupportTicket(payload: Record<string, any>) {
    return post<Record<string, any>>(UI_ROUTES.tickets.create, payload, apiV2);
  },
  uploadSupportTicketAttachment(
    file: { uri: string; name?: string; type?: string },
    options?: { onProgress?: (percent: number) => void; signal?: AbortSignal },
  ) {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      name: file.name ?? `attachment-${Date.now()}`,
      type: file.type ?? 'application/octet-stream',
    } as any);

    return apiV2
      .post<ApiResponse<Record<string, any>>>(UI_ROUTES.tickets.upload, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
        onUploadProgress: (event) => {
          if (!options?.onProgress) return;
          if (!event.total || event.total <= 0) {
            options.onProgress(0);
            return;
          }
          const percent = Math.max(0, Math.min(100, Math.round((event.loaded * 100) / event.total)));
          options.onProgress(percent);
        },
        signal: options?.signal,
      })
      .then(({ data }) => ensureSuccess(data).data as Record<string, any>);
  },
  replySupportTicket(id: string | number, payload: Record<string, any>) {
    return post<Record<string, any>>(UI_ROUTES.tickets.reply(id), payload, apiV2);
  },
  closeSupportTicket(id: string | number) {
    return post<Record<string, any>>(UI_ROUTES.tickets.close(id), undefined, apiV2);
  },
  getVirtualCards(params?: { sync?: boolean; sync_transactions?: boolean }) {
    return backendGet<{ cards: any[]; available_networks?: string[] }>(
      UI_ROUTES.virtualCard.list,
      {
        requiresAuth: true,
        params,
      },
      (payload) => ({
        cards: Array.isArray(payload?.cards) ? payload.cards : [],
        available_networks: Array.isArray(payload?.available_networks) ? payload.available_networks : undefined,
      }),
    );
  },
  getVirtualCardDetails(id: string | number, params?: { sync?: boolean; sync_transactions?: boolean }) {
    return backendGet<Record<string, any>>(
      UI_ROUTES.virtualCard.view(id),
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  getVirtualCardConfidential(id: string | number, payload: { pin: string }) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.confidential(id), {
      requiresAuth: true,
      body: payload,
    });
  },
  getVirtualCardTransactions(params?: {
    card_id?: string;
    page?: number;
    limit?: number;
    direction?: 'debit' | 'credit';
    status?: string;
    type?: string;
    search?: string;
    from?: string;
    to?: string;
    sort?: 'asc' | 'desc';
  }) {
    return backendGet<{ transactions: any; pagination?: any }>(
      UI_ROUTES.virtualCard.transaction,
      {
        requiresAuth: true,
        params,
      },
      (payload) => ({
        transactions: Array.isArray(payload?.transactions) ? payload.transactions : [],
        pagination: payload?.pagination && typeof payload.pagination === 'object' ? payload.pagination : undefined,
      }),
    );
  },
  exportVirtualCardTransactions(params?: {
    card_id?: string;
    direction?: 'debit' | 'credit';
    status?: string;
    type?: string;
    search?: string;
    from?: string;
    to?: string;
    sort?: 'asc' | 'desc';
    format?: 'csv' | 'json';
  }) {
    return backendGet<Record<string, any>>(
      UI_ROUTES.virtualCard.transactionExport,
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  getVirtualCardTransactionDetails(
    id: string | number,
    params?: {
      card_id?: string;
    },
  ) {
    return backendGet<Record<string, any>>(
      UI_ROUTES.virtualCard.transactionDetails(id),
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  createVirtualCard(payload: Record<string, any>, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.store, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  addVirtualCardFund(id: string | number, payload: Record<string, any>, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.addFund(id), {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  withdrawVirtualCardFund(id: string | number, payload: Record<string, any>, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.withdraw(id), {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  upgradeVirtualCardLimit(id: string | number, payload: { pin: string }, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.upgradeLimit(id), {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  refreshVirtualCard(id: string | number, payload?: { sync_transactions?: boolean }) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.refresh(id), {
      requiresAuth: true,
      body: payload ?? {},
    });
  },
  updateVirtualCardControls(
    id: string | number,
    payload: { freeze?: boolean; online_enabled?: boolean; atm_enabled?: boolean },
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.controls(id), {
      requiresAuth: true,
      body: payload,
    });
  },
  /** A card's own preferences: its name, design, spending caps and alerts. */
  updateVirtualCardSettings(
    id: string | number,
    payload: {
      card_name?: string;
      theme?: string;
      daily_limit?: number | null;
      monthly_limit?: number | null;
      spend_alerts?: boolean;
      decline_alerts?: boolean;
    },
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.settings(id), {
      requiresAuth: true,
      body: payload,
    });
  },
  cancelVirtualCard(id: string | number) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.cancel(id), {
      requiresAuth: true,
      body: {},
    });
  },
  getGiftCardCatalog(params?: { country_code?: string; search?: string; limit?: number; currency?: string }) {
    return backendGet<Record<string, any>>(UI_ROUTES.giftCard.create, {
      requiresAuth: true,
      params,
    });
  },
  getGiftCardPreview(params: Record<string, any>) {
    return backendGet<Record<string, any>>(UI_ROUTES.giftCard.preview, {
      requiresAuth: true,
      params,
    });
  },
  purchaseGiftCard(id: string | number, payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `gift-card:${String(id)}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return backendPost<Record<string, any>>(UI_ROUTES.giftCard.purchase(id), {
      requiresAuth: true,
      body: payload,
      headers: { 'Idempotency-Key': key },
    });
  },
  getGiftCardDetails(id: string | number) {
    return backendGet<Record<string, any>>(UI_ROUTES.giftCard.details(id), { requiresAuth: true });
  },
  getInvestmentPlans() {
    return backendGet<Record<string, any>>(UI_ROUTES.investment.plan, { requiresAuth: true });
  },
  getInvestmentOverview() {
    return backendGet<Record<string, any>>(UI_ROUTES.investment.overview, { requiresAuth: true });
  },
  getInvestmentPreview(payload: Record<string, any>) {
    return backendPost<Record<string, any>>(UI_ROUTES.investment.preview, {
      requiresAuth: true,
      body: payload,
    });
  },
  createInvestment(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `investment:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return backendPost<Record<string, any>>(UI_ROUTES.investment.store, {
      requiresAuth: true,
      body: payload,
      headers: { 'Idempotency-Key': key },
    });
  },
  getInvestmentHistory() {
    return backendGet<Record<string, any>>(UI_ROUTES.investment.history, { requiresAuth: true });
  },
  getInvestmentDetails(id: string | number) {
    return backendGet<Record<string, any>>(UI_ROUTES.investment.details(id), { requiresAuth: true });
  },
  getInvestmentRedeemPreview(payload: Record<string, any>) {
    return backendPost<Record<string, any>>(UI_ROUTES.investment.redeemPreview, {
      requiresAuth: true,
      body: payload,
    });
  },
  redeemInvestment(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `investment:redeem:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return backendPost<Record<string, any>>(UI_ROUTES.investment.redeem, {
      requiresAuth: true,
      body: payload,
      headers: { 'Idempotency-Key': key },
    });
  },
  getInvestmentCancelPreview(payload: Record<string, any>) {
    return backendPost<Record<string, any>>(UI_ROUTES.investment.cancelPreview, {
      requiresAuth: true,
      body: payload,
    });
  },
  cancelInvestment(payload: Record<string, any>, idempotencyKey?: string) {
    const key = idempotencyKey ?? `investment:cancel:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
    return backendPost<Record<string, any>>(UI_ROUTES.investment.cancel, {
      requiresAuth: true,
      body: payload,
      headers: { 'Idempotency-Key': key },
    });
  },
  logout() {
    return post<Record<string, any>>(UI_ROUTES.v2Auth.logout, undefined, apiV2);
  },
};
