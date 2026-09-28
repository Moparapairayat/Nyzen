import { Platform } from 'react-native';
import { api, apiV2 } from './client';
import { ensureSuccess } from './helpers';
import { UI_ROUTES } from './routes';
import { getAuthToken } from './sessionHolder';
import { apiFetch } from '../../demo/demoFetch';
import type { ApiResponse, AuthData, AuthUser, Country } from './types';

type CountryResponse = {
  countries: Country[];
  selected_country_code?: string;
  /** Where the request came from, going by its internet address; absent when the server can't tell. */
  detected_country_code?: string;
};

export type LoginV2Payload = {
  email: string;
  password: string;
};

export type LoginStartData = {
  challenge_id: string;
  email: string;
  expires_in_seconds: number;
  resend_in_seconds?: number;
  remaining_resends?: number;
  remaining_attempts?: number;
  next_step?: 'email_otp' | 'pin';
  dev_code?: string;
};

export type LoginVerifyEmailOtpPayload = {
  challenge_id: string;
  code: string;
};

export type LoginVerifyEmailOtpData = {
  challenge_id: string;
  next_step: 'pin';
  expires_in_seconds: number;
};

export type LoginResendEmailOtpPayload = {
  challenge_id: string;
};

export type LoginVerifyPinPayload = {
  challenge_id: string;
  pin: string;
};

export type RefreshSessionPayload = {
  refresh_token: string;
};

export type MobileOtpStartData = {
  request_id: string;
  /** The number, partly hidden: +880•••••678 */
  sent_to: string;
  expires_in_seconds: number;
  resend_in_seconds: number;
  /** Only on a developer's machine with no WhatsApp number linked. */
  dev_code?: string;
};

export type RegisterV2Payload = {
  /** From the WhatsApp code step: proves the mobile number is theirs. */
  mobile_verification_token?: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  email?: string;
  /** Left out when signing up through Google or Apple. */
  password?: string;
  mobile_number?: string;
  country_code?: string;
  country_dial_code?: string;
  country?: string;
  pin?: string;
  registration_otp_token?: string;
  date_of_birth?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
  accept_terms?: boolean;
  accept_privacy?: boolean;
};

export type CheckUsernamePayload = {
  username: string;
};

export type CheckUsernameData = {
  username: string;
  available: boolean;
};

export type UsernamePolicyData = {
  min_length: number;
  max_length: number;
  allowed_pattern: string;
  allowed_chars_hint?: string;
};

export type CheckMobilePayload = {
  country_code: string;
  mobile_number: string;
};

export type CheckMobileData = {
  country_code: string;
  mobile_number: string;
  phone: string;
  available: boolean;
  expected_digits?: number | null;
};

export type PinPolicyData = {
  min_length: number;
  max_length: number;
};

export type CheckEmailPayload = {
  email: string;
};

export type CheckEmailData = {
  email: string;
  available: boolean;
  draft_exists?: boolean;
  draft?: {
    step?: string;
    first_name?: string | null;
    last_name?: string | null;
    username?: string | null;
    country?: string | null;
    mobile_number?: string | null;
    date_of_birth?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    zip?: string | null;
    expires_at?: string | null;
  } | null;
  resume?: {
    step?: string;
    next_screen?: string;
    requires_email_reverify?: boolean;
    summary?: string;
  } | null;
  recoverable_existing_account?: boolean;
};

export type RegisterOtpStartPayload = {
  email: string;
  first_name?: string;
  last_name?: string;
  country?: number | string;
  mobile_number?: string;
  phone?: string;
  request_id?: string;
};

export type RegisterOtpStartData = {
  request_id: string;
  sent_to: {
    email: string;
    phone?: string;
  };
  expires_in_seconds: number;
  resend_in_seconds?: number;
  remaining_resends?: number;
  remaining_attempts?: number;
  dev_codes?: {
    email_otp: string;
    phone_otp?: string;
  };
};

export type RegisterOtpVerifyPayload = {
  request_id: string;
  email: string;
  phone?: string;
  email_token: string;
  phone_token?: string;
};

export type RegisterOtpVerifyData = {
  verification_token: string;
  expires_in_seconds: number;
  draft?: {
    step?: string;
    first_name?: string | null;
    last_name?: string | null;
    username?: string | null;
    country?: string | null;
    mobile_number?: string | null;
    date_of_birth?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    zip?: string | null;
    expires_at?: string | null;
  } | null;
};

export type UpdateRegisterDraftPayload = {
  registration_otp_token: string;
  first_name?: string;
  last_name?: string;
  username?: string;
  country?: string;
  mobile_number?: string;
  date_of_birth?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
};

export type UpdateRegisterDraftData = {
  ok: boolean;
  draft?: {
    step?: string;
    first_name?: string | null;
    last_name?: string | null;
    username?: string | null;
    country?: string | null;
    mobile_number?: string | null;
    date_of_birth?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    zip?: string | null;
    expires_at?: string;
  };
};

export type PasswordResetStartPayload = {
  email: string;
  reset_id?: string;
};

export type PasswordResetStartData = {
  reset_id: string;
  sent_to: { email: string };
  expires_in_seconds: number;
  resend_in_seconds?: number;
  remaining_resends?: number;
  remaining_attempts?: number;
  dev_code?: string;
};

export type PasswordResetVerifyPayload = {
  reset_id: string;
  email: string;
  code: string;
};

export type PasswordResetVerifyData = {
  reset_token: string;
  expires_in_seconds: number;
};

export type PasswordResetConfirmPayload = {
  reset_token: string;
  password: string;
};

export type PinResetStartPayload = {
  email: string;
  reset_id?: string;
};

export type PinResetStartData = PasswordResetStartData;

export type PinResetVerifyPayload = {
  reset_id: string;
  email: string;
  code: string;
};

export type PinResetVerifyData = PasswordResetVerifyData;

export type PinResetConfirmPayload = {
  reset_token: string;
  pin: string;
};

export type SecurityStatusData = {
  has_transaction_pin: boolean;
  biometric_enabled: boolean;
  two_factor_enabled?: boolean;
  login_alerts?: boolean;
};

export type ChangePasswordPayload = {
  current_password: string;
  new_password: string;
};

export type ChangePinPayload = {
  current_pin: string;
  new_pin: string;
};

export type SetBiometricPayload = {
  enabled: boolean;
};


type BackendAuthResponse = {
  token?: string;
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  user?: Record<string, any>;
  wallet?: { balance?: number | string };
  registration_success?: {
    title?: string;
    subtitle?: string;
    kyc_required?: boolean;
    next_steps?: unknown;
    account?: {
      email?: string;
      username?: string | null;
      country_code?: string | null;
      wallet_currency?: string | null;
      created_at?: string | null;
    };
  };
};

function getBackendAuthBaseUrl() {
  const envBase =
    String(process.env.EXPO_PUBLIC_API_BASE_URL ?? process.env.EXPO_PUBLIC_API_URL ?? '').trim();
  if (envBase) return envBase.replace(/\/+$/, '');

  const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
  return `http://${host}:8000/api/v1`;
}

const backendAuthBaseUrl = getBackendAuthBaseUrl();
const backendAuthTimeoutMs = Math.max(
  3_000,
  Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS ?? 15_000) || 15_000,
);
const useBackendAuth =
  String(process.env.EXPO_PUBLIC_USE_BACKEND_AUTH ?? 'true').trim().toLowerCase() !== 'false';

const ok = <T,>(data: T, remark = 'ok'): ApiResponse<T> => ({
  status: 'success',
  remark,
  data,
});

function normalizeCountryCode(value: unknown): string | undefined {
  const raw = String(value ?? '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(raw)) return raw;
  return undefined;
}

function normalizePhone(country: unknown, mobileNumber: unknown): string | undefined {
  const mobile = String(mobileNumber ?? '').trim().replace(/[^\d+]/g, '');
  if (!mobile) return undefined;
  const dialCode = String(country ?? '').trim();
  if (dialCode.startsWith('+') && !mobile.startsWith('+')) {
    return `${dialCode}${mobile}`;
  }
  return mobile;
}

function normalizeBackendUser(
  user: Record<string, any> | null | undefined,
  walletBalance?: unknown,
): AuthUser {
  const src = user ?? {};
  const fullName = String(src.name ?? '').trim();
  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const first = String(src.firstname ?? nameParts[0] ?? '').trim();
  const last = String(src.lastname ?? nameParts.slice(1).join(' ') ?? '').trim();
  const resolvedBalance = Number(walletBalance ?? src.wallet?.balance ?? src.balance ?? 0);

  return {
    ...src,
    id: src.id ?? 0,
    firstname: first || undefined,
    lastname: last || undefined,
    name: fullName || [first, last].filter(Boolean).join(' ') || undefined,
    mobile: src.mobile ?? src.phone ?? src.mobile_number,
    balance: Number.isFinite(resolvedBalance) ? resolvedBalance : 0,
    role: src.role ?? 'user',
    kv: src.kv ?? 0,
    sv: src.sv ?? 1,
    ev: src.ev ?? 1,
    country_code: src.country_code ?? normalizeCountryCode(src.country),
  };
}

export type TrustedDevice = { id: string; name: string; platform: string; addedAt: string; lastUsedAt: string | null };

export type SocialSignInResult =
  | { status: 'signed_in'; auth: AuthData }
  | { status: 'new_account'; registrationToken: string; email: string; firstName: string; lastName: string };

function normalizeBackendAuthResponse(payload: BackendAuthResponse): AuthData {
  const nextSteps = Array.isArray(payload.registration_success?.next_steps)
    ? payload.registration_success?.next_steps
        .map((entry) => String(entry ?? '').trim())
        .filter(Boolean)
    : [];

  return {
    access_token: String(payload.token ?? payload.access_token ?? ''),
    refresh_token: payload.refresh_token ? String(payload.refresh_token) : undefined,
    token_type: String(payload.token_type ?? 'Bearer'),
    expires_in: Number.isFinite(Number(payload.expires_in)) ? Number(payload.expires_in) : 3600,
    user: normalizeBackendUser(payload.user, payload.wallet?.balance),
    registration_success: payload.registration_success
      ? {
          title: String(payload.registration_success.title ?? 'Account Created'),
          subtitle: String(payload.registration_success.subtitle ?? 'Your account is ready to use.'),
          kyc_required: Boolean(payload.registration_success.kyc_required ?? true),
          next_steps: nextSteps.length ? nextSteps : undefined,
          account: payload.registration_success.account
            ? {
                email: payload.registration_success.account.email
                  ? String(payload.registration_success.account.email)
                  : undefined,
                username: payload.registration_success.account.username ?? undefined,
                country_code: payload.registration_success.account.country_code ?? undefined,
                wallet_currency: payload.registration_success.account.wallet_currency ?? undefined,
                created_at: payload.registration_success.account.created_at ?? undefined,
              }
            : undefined,
        }
      : undefined,
  };
}

function throwBackendError(statusCode: number, payload: any): never {
  const message =
    (typeof payload?.message === 'string' && payload.message.trim()) ||
    (Array.isArray(payload?.message) && typeof payload.message[0] === 'string'
      ? payload.message[0]
      : '') ||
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

async function backendRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'DELETE';
    body?: Record<string, any>;
    requiresAuth?: boolean;
  },
  mapResponse: (payload: any) => T,
): Promise<ApiResponse<T>> {
  const method = options.method ?? 'GET';
  const endpoint = `${backendAuthBaseUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  if (options.requiresAuth) {
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const timeoutController =
    typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId =
    timeoutController
      ? setTimeout(() => timeoutController.abort(), backendAuthTimeoutMs)
      : null;

  let response: Response;
  try {
    response = await apiFetch(endpoint, {
      method,
      headers,
      body: method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined,
      signal: timeoutController?.signal,
    });
  } catch (error: any) {
    const isAbortError = String(error?.name ?? '').toLowerCase() === 'aborterror';
    const isNetworkError = /network request failed/i.test(String(error?.message ?? ''));

    if (isAbortError) {
      throwBackendError(408, {
        status: 'error',
        remark: 'timeout',
        message: ['Request timed out. Please check your internet and try again.'],
      });
    }

    if (isNetworkError) {
      throwBackendError(503, {
        status: 'error',
        remark: 'network',
        message: ['Network request failed. Please check your internet and try again.'],
      });
    }

    throw error;
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }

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

  return ok(mapResponse(payload));
}

async function post<T>(url: string, payload?: Record<string, any>, client = api) {
  const { data } = await client.post<ApiResponse<T>>(url, payload);
  return ensureSuccess(data);
}

async function get<T>(url: string, client = api) {
  const { data } = await client.get<ApiResponse<T>>(url);
  return ensureSuccess(data);
}

export const authService = {
  async getUsernamePolicy() {
    if (useBackendAuth) {
      return backendRequest<UsernamePolicyData>(
        UI_ROUTES.v2Auth.usernamePolicy,
        {
          method: 'GET',
          requiresAuth: false,
        },
        (response) => {
          const minLength = Number(response?.min_length ?? 3);
          const maxLength = Number(response?.max_length ?? 20);
          const normalizedMin = Number.isFinite(minLength) ? Math.max(3, Math.min(20, minLength)) : 3;
          const normalizedMax = Number.isFinite(maxLength)
            ? Math.max(normalizedMin, Math.min(30, maxLength))
            : 20;

          return {
            min_length: normalizedMin,
            max_length: normalizedMax,
            allowed_pattern: String(response?.allowed_pattern ?? '^[a-z][a-z0-9._]*$'),
            allowed_chars_hint: String(response?.allowed_chars_hint ?? 'letters, numbers, dot, underscore'),
          };
        },
      );
    }

    return ok<UsernamePolicyData>({
      min_length: 3,
      max_length: 20,
      allowed_pattern: '^[a-z][a-z0-9._]*$',
      allowed_chars_hint: 'letters, numbers, dot, underscore',
    });
  },
  async checkMobile(payload: CheckMobilePayload) {
    if (useBackendAuth) {
      return backendRequest<CheckMobileData>(
        UI_ROUTES.v2Auth.checkMobile,
        {
          method: 'POST',
          body: {
            country_code: String(payload.country_code ?? '').trim().toUpperCase(),
            mobile_number: String(payload.mobile_number ?? '').replace(/[^\d]/g, ''),
          },
          requiresAuth: false,
        },
        (response) => ({
          country_code: String(response?.country_code ?? '').trim().toUpperCase(),
          mobile_number: String(response?.mobile_number ?? '').replace(/[^\d]/g, ''),
          phone: String(response?.phone ?? '').trim(),
          available: Boolean(response?.available),
          expected_digits: Number.isFinite(Number(response?.expected_digits))
            ? Number(response?.expected_digits)
            : undefined,
        }),
      );
    }

    return ok<CheckMobileData>({
      country_code: String(payload.country_code ?? '').trim().toUpperCase(),
      mobile_number: String(payload.mobile_number ?? '').replace(/[^\d]/g, ''),
      phone: String(payload.mobile_number ?? '').replace(/[^\d]/g, ''),
      available: true,
    });
  },
  async getPinPolicy() {
    if (useBackendAuth) {
      return backendRequest<PinPolicyData>(
        UI_ROUTES.v2Auth.pinPolicy,
        {
          method: 'GET',
          requiresAuth: false,
        },
        (response) => {
          const minLength = Number(response?.min_length ?? 6);
          const maxLength = Number(response?.max_length ?? 6);
          const normalizedMin = Number.isFinite(minLength) ? Math.max(4, Math.min(10, minLength)) : 6;
          const normalizedMax = Number.isFinite(maxLength)
            ? Math.max(normalizedMin, Math.min(12, maxLength))
            : normalizedMin;

          return {
            min_length: normalizedMin,
            max_length: normalizedMax,
          };
        },
      );
    }

    return ok<PinPolicyData>({
      min_length: 6,
      max_length: 6,
    });
  },
  async checkUsername(payload: CheckUsernamePayload) {
    if (useBackendAuth) {
      return backendRequest<CheckUsernameData>(
        UI_ROUTES.v2Auth.checkUsername,
        {
          method: 'POST',
          body: {
            username: String(payload.username ?? '').trim().toLowerCase(),
          },
          requiresAuth: false,
        },
        (response) => ({
          username: String(response?.username ?? '').trim().toLowerCase(),
          available: Boolean(response?.available),
        }),
      );
    }
    return post<CheckUsernameData>(UI_ROUTES.v2Auth.checkUsername, payload, apiV2);
  },
  /** Sends a code to the sign-up mobile number on WhatsApp. */
  async startMobileOtp(payload: { country_code: string; mobile_number: string }) {
    if (!useBackendAuth) {
      return { data: { request_id: 'demo', sent_to: '', expires_in_seconds: 600, resend_in_seconds: 60, dev_code: '123456' } };
    }
    return backendRequest<MobileOtpStartData>(
      UI_ROUTES.v2Auth.mobileOtpStart,
      { method: 'POST', body: payload, requiresAuth: false },
      (response) => ({
        request_id: String(response?.request_id ?? ''),
        sent_to: String(response?.sent_to ?? ''),
        expires_in_seconds: Number(response?.expires_in_seconds ?? 0),
        resend_in_seconds: Number(response?.resend_in_seconds ?? 60),
        dev_code: response?.dev_code ? String(response.dev_code) : undefined,
      }),
    );
  },
  /** Checks the WhatsApp code; the proof it returns goes with the sign-up. */
  async verifyMobileOtp(payload: { request_id: string; code: string }) {
    if (!useBackendAuth) return { data: { mobile_verification_token: 'demo' } };
    return backendRequest<{ mobile_verification_token: string }>(
      UI_ROUTES.v2Auth.mobileOtpVerify,
      { method: 'POST', body: payload, requiresAuth: false },
      (response) => ({ mobile_verification_token: String(response?.mobile_verification_token ?? '') }),
    );
  },
  /** Asks the server whether a new password passes its rule, including the data-breach check. */
  async checkPassword(password: string) {
    if (!useBackendAuth) return { ok: true };
    const response = await backendRequest<{ ok: boolean }>(
      UI_ROUTES.v2Auth.checkPassword,
      { method: 'POST', body: { password }, requiresAuth: false },
      (payload) => ({ ok: Boolean(payload?.ok) }),
    );
    return response.data ?? { ok: false };
  },
  async checkEmail(payload: CheckEmailPayload) {
    if (useBackendAuth) {
      return backendRequest<CheckEmailData>(
        UI_ROUTES.v2Auth.checkEmail,
        {
          method: 'POST',
          body: {
            email: String(payload.email ?? '').trim().toLowerCase(),
          },
          requiresAuth: false,
        },
        (response) => ({
          email: String(response?.email ?? payload.email ?? '').trim().toLowerCase(),
          available: Boolean(response?.available),
          draft_exists: Boolean(response?.draft_exists),
          draft: response?.draft ?? null,
          resume: response?.resume ?? null,
          recoverable_existing_account: Boolean(response?.recoverable_existing_account),
        }),
      );
    }
    return post<CheckEmailData>(UI_ROUTES.v2Auth.checkEmail, payload, apiV2);
  },
  async getRegisterDraftStatus(payload: CheckEmailPayload) {
    if (useBackendAuth) {
      return backendRequest<CheckEmailData>(
        UI_ROUTES.v2Auth.registerDraftStatus,
        {
          method: 'POST',
          body: {
            email: String(payload.email ?? '').trim().toLowerCase(),
          },
          requiresAuth: false,
        },
        (response) => ({
          email: String(response?.email ?? payload.email ?? '').trim().toLowerCase(),
          available: Boolean(response?.available),
          draft_exists: Boolean(response?.draft_exists),
          draft: response?.draft ?? null,
          resume: response?.resume ?? null,
          recoverable_existing_account: Boolean(response?.recoverable_existing_account),
        }),
      );
    }
    return post<CheckEmailData>(UI_ROUTES.v2Auth.registerDraftStatus, payload, apiV2);
  },
  async resetRegisterDraft(payload: CheckEmailPayload) {
    if (useBackendAuth) {
      return backendRequest<{ ok: boolean; email: string }>(
        UI_ROUTES.v2Auth.registerDraftReset,
        {
          method: 'POST',
          body: {
            email: String(payload.email ?? '').trim().toLowerCase(),
          },
          requiresAuth: false,
        },
        (response) => ({
          ok: Boolean(response?.ok ?? true),
          email: String(response?.email ?? payload.email ?? '').trim().toLowerCase(),
        }),
      );
    }
    return post<{ ok: boolean; email: string }>(UI_ROUTES.v2Auth.registerDraftReset, payload, apiV2);
  },
  async updateRegisterDraft(payload: UpdateRegisterDraftPayload) {
    if (useBackendAuth) {
      return backendRequest<UpdateRegisterDraftData>(
        UI_ROUTES.v2Auth.updateRegisterDraft,
        {
          method: 'POST',
          body: payload as Record<string, any>,
          requiresAuth: false,
        },
        (response) => ({
          ok: Boolean(response?.ok ?? true),
          draft: response?.draft ?? undefined,
        }),
      );
    }
    return post<UpdateRegisterDraftData>(UI_ROUTES.v2Auth.updateRegisterDraft, payload, apiV2);
  },
  async register(payload: RegisterV2Payload) {
    if (useBackendAuth) {
      const email = String(payload.email ?? '').trim().toLowerCase();
      const firstName = String(payload.first_name ?? '').trim();
      const lastName = String(payload.last_name ?? '').trim();
      const fallbackName = String(payload.username ?? email.split('@')[0] ?? 'NyZen User').trim();
      const countryCode = normalizeCountryCode(payload.country_code ?? payload.country);
      const countryDialCode = String(payload.country_dial_code ?? payload.country ?? '').trim();
      const mobileDigits = String(payload.mobile_number ?? '').replace(/[^\d]/g, '');
      const phone = normalizePhone(
        countryDialCode.startsWith('+') ? countryDialCode : payload.country,
        mobileDigits,
      );

      return backendRequest<AuthData>(
        '/auth/register',
        {
          method: 'POST',
          requiresAuth: false,
          body: {
            name: [firstName, lastName].filter(Boolean).join(' ') || fallbackName,
            ...(firstName ? { first_name: firstName } : {}),
            ...(lastName ? { last_name: lastName } : {}),
            ...(payload.username ? { username: String(payload.username).trim().toLowerCase() } : {}),
            email,
            password: payload.password,
            ...(payload.pin ? { pin: String(payload.pin).trim() } : {}),
            ...(payload.registration_otp_token
              ? { registration_otp_token: String(payload.registration_otp_token).trim() }
              : {}),
            ...(phone ? { phone } : {}),
            ...(mobileDigits ? { mobile_number: mobileDigits } : {}),
            ...(payload.mobile_verification_token
              ? { mobile_verification_token: String(payload.mobile_verification_token) }
              : {}),
            ...(countryDialCode.startsWith('+') ? { country_dial_code: countryDialCode } : {}),
            ...(countryCode ? { country_code: countryCode } : {}),
            ...(payload.date_of_birth ? { date_of_birth: payload.date_of_birth } : {}),
            ...(payload.address ? { address: String(payload.address).trim() } : {}),
            ...(payload.city ? { city: String(payload.city).trim() } : {}),
            ...(payload.state ? { state: String(payload.state).trim() } : {}),
            ...(payload.zip ? { zip: String(payload.zip).trim() } : {}),
            accept_terms: Boolean(payload.accept_terms),
            accept_privacy: Boolean(payload.accept_privacy),
            currency: 'USD',
          },
        },
        normalizeBackendAuthResponse,
      );
    }
    return post<AuthData>(UI_ROUTES.v2Auth.register, payload, apiV2);
  },
  async loginV2(payload: LoginV2Payload) {
    if (useBackendAuth) {
      return backendRequest<AuthData>(
        '/auth/login',
        {
          method: 'POST',
          requiresAuth: false,
          body: {
            email: String(payload.email ?? '').trim().toLowerCase(),
            password: payload.password,
          },
        },
        normalizeBackendAuthResponse,
      );
    }
    return post<AuthData>(UI_ROUTES.v2Auth.login, payload, apiV2);
  },
  /**
   * Signing in with Google or Apple. A known person comes back signed in; someone new comes back
   * with proof their email is verified, to carry on signing up without a code or a password.
   */
  async socialSignIn(payload: { provider: 'google' | 'apple'; id_token: string; first_name?: string; last_name?: string }) {
    return backendRequest<SocialSignInResult>(
      '/auth/social',
      { method: 'POST', requiresAuth: false, body: payload },
      (raw: any): SocialSignInResult =>
        raw?.status === 'signed_in'
          ? { status: 'signed_in', auth: normalizeBackendAuthResponse(raw) }
          : {
              status: 'new_account',
              registrationToken: String(raw?.registration_otp_token ?? ''),
              email: String(raw?.email ?? ''),
              firstName: raw?.first_name ? String(raw.first_name) : '',
              lastName: raw?.last_name ? String(raw.last_name) : '',
            },
    );
  },
  /** Gives this phone a secret for fingerprint login; the secret comes back this once. */
  async enrollTrustedDevice(payload: { name: string; platform: 'android' | 'ios'; device_id?: string }) {
    return backendRequest<{ device_id: string; secret: string }>(
      '/auth/devices',
      { method: 'POST', requiresAuth: true, body: payload },
      (raw: any) => ({ device_id: String(raw?.device_id ?? ''), secret: String(raw?.secret ?? '') }),
    );
  },
  /** Logs in with the secret the fingerprint unlocked. */
  async biometricLogin(payload: { device_id: string; secret: string }) {
    return backendRequest<AuthData>('/auth/biometric', { method: 'POST', requiresAuth: false, body: payload }, normalizeBackendAuthResponse);
  },
  /** The phones that can log in with a fingerprint. */
  async listTrustedDevices() {
    return backendRequest<TrustedDevice[]>('/auth/devices', { method: 'GET', requiresAuth: true }, (raw: any) =>
      (Array.isArray(raw?.devices) ? raw.devices : []).map((device: any) => ({
        id: String(device.id ?? ''),
        name: String(device.name ?? 'Phone'),
        platform: String(device.platform ?? ''),
        addedAt: String(device.added_at ?? ''),
        lastUsedAt: device.last_used_at ? String(device.last_used_at) : null,
      })),
    );
  },
  async removeTrustedDevice(deviceId: string) {
    return backendRequest<{ ok: boolean }>(
      `/auth/devices/${encodeURIComponent(deviceId)}`,
      { method: 'DELETE', requiresAuth: true },
      () => ({ ok: true }),
    );
  },
  async loginStart(payload: LoginV2Payload) {
    return post<LoginStartData>(UI_ROUTES.v2Auth.loginStart, payload, apiV2);
  },
  async verifyLoginEmailOtp(payload: LoginVerifyEmailOtpPayload) {
    return post<LoginVerifyEmailOtpData>(UI_ROUTES.v2Auth.loginVerifyEmailOtp, payload, apiV2);
  },
  async resendLoginEmailOtp(payload: LoginResendEmailOtpPayload) {
    return post<LoginStartData>(UI_ROUTES.v2Auth.loginResendEmailOtp, payload, apiV2);
  },
  async verifyLoginPin(payload: LoginVerifyPinPayload) {
    return post<AuthData>(UI_ROUTES.v2Auth.loginVerifyPin, payload, apiV2);
  },
  async refreshSession(payload: RefreshSessionPayload) {
    return post<AuthData>(UI_ROUTES.v2Auth.refresh, payload, apiV2);
  },
  async startRegisterOtp(payload: RegisterOtpStartPayload) {
    if (useBackendAuth) {
      return backendRequest<RegisterOtpStartData>(
        UI_ROUTES.v2Auth.registerOtpStart,
        {
          method: 'POST',
          body: {
            ...payload,
            email: String(payload.email ?? '').trim().toLowerCase(),
          } as Record<string, any>,
          requiresAuth: false,
        },
        (response) => ({
          request_id: String(response?.request_id ?? ''),
          sent_to: {
            email: String(response?.sent_to?.email ?? payload.email ?? '').trim().toLowerCase(),
            ...(response?.sent_to?.phone ? { phone: String(response.sent_to.phone) } : {}),
          },
          expires_in_seconds: Number(response?.expires_in_seconds ?? 0),
          resend_in_seconds: Number(response?.resend_in_seconds ?? 30),
          remaining_resends: Number(response?.remaining_resends ?? 0),
          remaining_attempts: Number(response?.remaining_attempts ?? 0),
        }),
      );
    }
    return post<RegisterOtpStartData>(UI_ROUTES.v2Auth.registerOtpStart, payload, apiV2);
  },
  async verifyRegisterOtp(payload: RegisterOtpVerifyPayload) {
    if (useBackendAuth) {
      return backendRequest<RegisterOtpVerifyData>(
        UI_ROUTES.v2Auth.registerOtpVerify,
        {
          method: 'POST',
          body: {
            request_id: payload.request_id,
            email: String(payload.email ?? '').trim().toLowerCase(),
            email_token: String(payload.email_token ?? '').trim(),
            ...(payload.phone ? { phone: payload.phone } : {}),
            ...(payload.phone_token ? { phone_token: payload.phone_token } : {}),
          },
          requiresAuth: false,
        },
        (response) => ({
          verification_token: String(response?.verification_token ?? ''),
          expires_in_seconds: Number(response?.expires_in_seconds ?? 0),
          draft: response?.draft ?? null,
        }),
      );
    }
    return post<RegisterOtpVerifyData>(UI_ROUTES.v2Auth.registerOtpVerify, payload, apiV2);
  },
  async startPasswordReset(payload: PasswordResetStartPayload) {
    if (useBackendAuth) {
      return backendRequest<PasswordResetStartData>(
        UI_ROUTES.v2Auth.passwordResetStart,
        {
          method: 'POST',
          body: {
            email: String(payload.email ?? '').trim().toLowerCase(),
            ...(payload.reset_id ? { reset_id: payload.reset_id } : {}),
          },
          requiresAuth: false,
        },
        (response) => ({
          reset_id: String(response?.reset_id ?? ''),
          sent_to: {
            email: String(response?.sent_to?.email ?? payload.email ?? '').trim().toLowerCase(),
          },
          expires_in_seconds: Number(response?.expires_in_seconds ?? 0),
          resend_in_seconds: Number(response?.resend_in_seconds ?? 30),
          remaining_resends: Number(response?.remaining_resends ?? 0),
          remaining_attempts: Number(response?.remaining_attempts ?? 0),
        }),
      );
    }
    return post<PasswordResetStartData>(UI_ROUTES.v2Auth.passwordResetStart, payload, apiV2);
  },
  async verifyPasswordReset(payload: PasswordResetVerifyPayload) {
    if (useBackendAuth) {
      return backendRequest<PasswordResetVerifyData>(
        UI_ROUTES.v2Auth.passwordResetVerify,
        {
          method: 'POST',
          body: {
            reset_id: payload.reset_id,
            email: String(payload.email ?? '').trim().toLowerCase(),
            code: String(payload.code ?? '').trim(),
          },
          requiresAuth: false,
        },
        (response) => ({
          reset_token: String(response?.reset_token ?? ''),
          expires_in_seconds: Number(response?.expires_in_seconds ?? 0),
        }),
      );
    }
    return post<PasswordResetVerifyData>(UI_ROUTES.v2Auth.passwordResetVerify, payload, apiV2);
  },
  async confirmPasswordReset(payload: PasswordResetConfirmPayload) {
    if (useBackendAuth) {
      return backendRequest<{ ok: true }>(
        UI_ROUTES.v2Auth.passwordResetConfirm,
        {
          method: 'POST',
          body: {
            reset_token: String(payload.reset_token ?? '').trim(),
            password: payload.password,
          },
          requiresAuth: false,
        },
        () => ({ ok: true }),
      );
    }
    return post<{ ok: true }>(UI_ROUTES.v2Auth.passwordResetConfirm, payload, apiV2);
  },
  async startPinReset(payload: PinResetStartPayload) {
    if (useBackendAuth) {
      return backendRequest<PinResetStartData>(
        UI_ROUTES.v2Auth.pinResetStart,
        {
          method: 'POST',
          body: {
            email: String(payload.email ?? '').trim().toLowerCase(),
            ...(payload.reset_id ? { reset_id: payload.reset_id } : {}),
          },
          requiresAuth: false,
        },
        (response) => ({
          reset_id: String(response?.reset_id ?? ''),
          sent_to: {
            email: String(response?.sent_to?.email ?? payload.email ?? '').trim().toLowerCase(),
          },
          expires_in_seconds: Number(response?.expires_in_seconds ?? 0),
          resend_in_seconds: Number(response?.resend_in_seconds ?? 30),
          remaining_resends: Number(response?.remaining_resends ?? 0),
          remaining_attempts: Number(response?.remaining_attempts ?? 0),
        }),
      );
    }
    return post<PinResetStartData>(UI_ROUTES.v2Auth.pinResetStart, payload, apiV2);
  },
  async verifyPinReset(payload: PinResetVerifyPayload) {
    if (useBackendAuth) {
      return backendRequest<PinResetVerifyData>(
        UI_ROUTES.v2Auth.pinResetVerify,
        {
          method: 'POST',
          body: {
            reset_id: payload.reset_id,
            email: String(payload.email ?? '').trim().toLowerCase(),
            code: String(payload.code ?? '').trim(),
          },
          requiresAuth: false,
        },
        (response) => ({
          reset_token: String(response?.reset_token ?? ''),
          expires_in_seconds: Number(response?.expires_in_seconds ?? 0),
        }),
      );
    }
    return post<PinResetVerifyData>(UI_ROUTES.v2Auth.pinResetVerify, payload, apiV2);
  },
  async confirmPinReset(payload: PinResetConfirmPayload) {
    if (useBackendAuth) {
      return backendRequest<{ ok: true }>(
        UI_ROUTES.v2Auth.pinResetConfirm,
        {
          method: 'POST',
          body: {
            reset_token: String(payload.reset_token ?? '').trim(),
            pin: String(payload.pin ?? '').trim(),
          },
          requiresAuth: false,
        },
        () => ({ ok: true }),
      );
    }
    return post<{ ok: true }>(UI_ROUTES.v2Auth.pinResetConfirm, payload, apiV2);
  },
  async checkTokenV2(token: string) {
    return post<{ token: string; user?: Record<string, any> }>(UI_ROUTES.v2Auth.checkToken, { token }, apiV2);
  },
  async me() {
    if (useBackendAuth) {
      return backendRequest<{ user: Record<string, any> }>(
        '/auth/me',
        { method: 'GET', requiresAuth: true },
        (payload) => ({
          user: normalizeBackendUser(payload?.user),
        }),
      );
    }
    return get<{ user: Record<string, any> }>(UI_ROUTES.v2Auth.me, apiV2);
  },
  async getSecurityStatus() {
    return get<SecurityStatusData>(UI_ROUTES.v2Auth.securityStatus, apiV2);
  },
  async changePassword(payload: ChangePasswordPayload) {
    return post<{ ok: boolean }>(UI_ROUTES.v2Auth.securityChangePassword, payload, apiV2);
  },
  async changePin(payload: ChangePinPayload) {
    return post<{ ok: boolean }>(UI_ROUTES.v2Auth.securityChangePin, payload, apiV2);
  },
  async setBiometric(payload: SetBiometricPayload) {
    return post<{ biometric_enabled: boolean }>(UI_ROUTES.v2Auth.securityBiometric, payload, apiV2);
  },
  async getCountries() {
    if (useBackendAuth) {
      const response = await backendRequest<CountryResponse>(
        UI_ROUTES.app.countries,
        {
          method: 'GET',
          requiresAuth: false,
        },
        (payload) => ({
          countries: Array.isArray(payload?.countries) ? payload.countries : [],
          selected_country_code: normalizeCountryCode(payload?.selected_country_code) ?? 'BD',
          detected_country_code: normalizeCountryCode(payload?.detected_country_code),
        }),
      );

      return response.data ?? { countries: [] };
    }

    const response = await get<CountryResponse>(UI_ROUTES.app.countries, apiV2);
    return response.data ?? { countries: [] };
  },
  async logout(payload?: { refresh_token?: string }) {
    if (useBackendAuth) {
      return backendRequest<Record<string, any>>(
        '/auth/logout',
        { method: 'POST', requiresAuth: true, body: payload ?? {} },
        (response) => response ?? { ok: true },
      );
    }
    return post<Record<string, any>>(UI_ROUTES.v2Auth.logout, payload, apiV2);
  },
};
