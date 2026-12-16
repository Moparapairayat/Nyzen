import { Platform } from 'react-native';
import type { ApiResponse } from './types';
import { getAuthToken } from './sessionHolder';
import { apiFetch } from './apiFetch';
import { bindIdempotencyKey } from './idempotency';

type RequestConfig = {
  params?: Record<string, any>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  onUploadProgress?: (event: { loaded: number; total?: number }) => void;
};

type ClientResponse<T> = Promise<{ data: T }>;

type Client = {
  get<T = any>(url: string, config?: RequestConfig): ClientResponse<T>;
  post<T = any>(url: string, payload?: any, config?: RequestConfig): ClientResponse<T>;
  delete<T = any>(url: string): ClientResponse<T>;
};

let unauthorizedHandler: (() => void) | null = null;
const pathOnly = (url: string) => (String(url || '').split('?')[0] || '/').replace(/\/+$/, '') || '/';
const serializeQuery = (params?: Record<string, any>) => {
  if (!params || typeof params !== 'object') return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.append(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
};

const ok = <T,>(data: T): ApiResponse<T> => ({ status: 'success', remark: 'ok', data });

const resolveBackendBaseUrl = () => {
  const envBase =
    String(process.env.EXPO_PUBLIC_API_BASE_URL ?? process.env.EXPO_PUBLIC_API_URL ?? '').trim();
  if (envBase) return envBase.replace(/\/+$/, '');

  const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
  return `http://${host}:8000/api/v1`;
};

const backendBaseUrl = resolveBackendBaseUrl();
const backendRequestTimeoutMs = Math.max(
  3_000,
  Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS ?? 15_000) || 15_000,
);

const backendFail = (message: string, statusCode: number, payload?: any): never => {
  const error = new Error(message) as Error & { response?: any };
  error.response = {
    status: statusCode,
    data:
      payload ??
      {
        status: 'error',
        remark: 'error',
        message: [message],
      },
  };
  throw error;
};

const mapBackendErrorMessage = (payload: any, statusCode: number) => {
  const message =
    (typeof payload?.message === 'string' && payload.message.trim()) ||
    (Array.isArray(payload?.message) && typeof payload.message[0] === 'string'
      ? payload.message[0]
      : '') ||
    (payload?.errors && typeof payload.errors === 'object'
      ? String(Object.values(payload.errors).flat()[0] ?? '').trim()
      : '');

  return message || `Request failed (${statusCode})`;
};

const normalizeHeaders = (headers?: Record<string, string>) => {
  const mapped: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (typeof value !== 'string') continue;
    mapped[key] = value;
  }
  return mapped;
};

const backendRequest = async (
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  payload?: any,
  config?: RequestConfig,
): Promise<ApiResponse<any>> => {
  const path = pathOnly(url);
  const endpoint = `${backendBaseUrl}${path.startsWith('/') ? path : `/${path}`}${
    method === 'GET' ? serializeQuery(config?.params) : ''
  }`;
  const headers = normalizeHeaders(config?.headers);
  if (!headers.Accept) {
    headers.Accept = 'application/json';
  }

  const token = getAuthToken();
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  let body: BodyInit | undefined;
  if (method !== 'GET' && method !== 'DELETE') {
    const isFormData = typeof FormData !== 'undefined' && payload instanceof FormData;
    if (isFormData) {
      body = payload as FormData;
      delete headers['Content-Type'];
      delete headers['content-type'];
    } else {
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      const jsonPayload = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
      bindIdempotencyKey(headers, jsonPayload);
      body = JSON.stringify(jsonPayload);
    }
  }

  const timeoutController =
    !config?.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const requestSignal = config?.signal ?? timeoutController?.signal;
  const timeoutId =
    timeoutController
      ? setTimeout(() => timeoutController.abort(), backendRequestTimeoutMs)
      : null;

  let response: Response;
  try {
    response = await apiFetch(endpoint, {
      method,
      headers,
      body,
      signal: requestSignal,
    });
  } catch (error: any) {
    const isAbortError = String(error?.name ?? '').toLowerCase() === 'aborterror';
    const isNetworkError = /network request failed/i.test(String(error?.message ?? ''));

    if (isAbortError && timeoutController) {
      backendFail(
        'Request timed out. Please check your internet and try again.',
        408,
        { status: 'error', remark: 'timeout', message: ['Request timed out.'] },
      );
    }

    if (isNetworkError) {
      backendFail(
        'Network request failed. Please check your internet and try again.',
        503,
        { status: 'error', remark: 'network', message: ['Network request failed.'] },
      );
    }

    throw error;
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }

  const raw = await response.text();
  let parsed: any = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { message: raw };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }
    backendFail(mapBackendErrorMessage(parsed, response.status), response.status, parsed);
  }

  if (config?.onUploadProgress) {
    config.onUploadProgress({ loaded: 1, total: 1 });
  }

  return ok(parsed);
};

const createClient = (): Client => ({
  async get<T = any>(url: string, config?: RequestConfig) {
    return { data: (await backendRequest('GET', url, undefined, config)) as unknown as T };
  },
  async post<T = any>(url: string, payload?: any, config?: RequestConfig) {
    return { data: (await backendRequest('POST', url, payload, config)) as unknown as T };
  },
  async delete<T = any>(url: string) {
    return { data: (await backendRequest('DELETE', url)) as unknown as T };
  },
});

export const api = createClient();
export const apiV2 = createClient();

export const setUnauthorizedHandler = (handler?: (() => void) | null) => {
  unauthorizedHandler = handler ?? null;
};
