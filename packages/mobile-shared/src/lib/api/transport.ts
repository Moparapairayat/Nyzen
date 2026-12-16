import { Platform } from 'react-native';
import { api } from './client';
import { ensureSuccess } from './helpers';
import { getAuthToken } from './sessionHolder';
import { apiFetch } from './apiFetch';
import { bindIdempotencyKey } from './idempotency';
import type { ApiResponse } from './types';

type ApiClient = typeof api;

/*
 * The two ways the app talks to the server:
 * - `get` / `post` / `uploadForm` go through axios and unwrap the `{ status, data }` envelope;
 * - `backendGet` / `backendPost` / `backendDelete` call the v1 JSON API with fetch and hand back its body.
 */

export async function get<T>(url: string, params?: Record<string, any>, client: ApiClient = api) {
  const { data } = await client.get<ApiResponse<T>>(url, params ? { params } : undefined);
  return ensureSuccess(data).data as T | undefined;
}

export async function post<T>(url: string, payload?: Record<string, any>, client: ApiClient = api) {
  const { data } = await client.post<ApiResponse<T>>(url, payload);
  return ensureSuccess(data).data as T | undefined;
}

export type UploadFile = { uri: string; name?: string; type?: string };
export type UploadOptions = { onProgress?: (percent: number) => void; signal?: AbortSignal };

/** Sends one file as multipart form data, reporting progress from 0 to 100. */
export async function uploadForm(
  client: ApiClient,
  url: string,
  field: string,
  file: Required<UploadFile>,
  options?: UploadOptions,
  fields?: Record<string, string>,
) {
  const formData = new FormData();
  formData.append(field, file as any);
  for (const [key, value] of Object.entries(fields ?? {})) formData.append(key, value);
  const { data } = await client.post<ApiResponse<Record<string, any>>>(url, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: (event) => {
      if (!options?.onProgress) return;
      const percent = event.total ? Math.round((event.loaded * 100) / event.total) : 0;
      options.onProgress(Math.max(0, Math.min(100, percent)));
    },
    signal: options?.signal,
  });
  return ensureSuccess(data).data as Record<string, any>;
}

function backendBaseUrl() {
  const envBase = String(process.env.EXPO_PUBLIC_API_BASE_URL ?? process.env.EXPO_PUBLIC_API_URL ?? '').trim();
  if (envBase) return envBase.replace(/\/+$/, '');
  const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
  return `http://${host}:8000/api/v1`;
}

const BASE_URL = backendBaseUrl();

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
    data: payload ?? { status: 'error', remark: 'error', message: [message] },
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

type BackendOptions = {
  params?: Record<string, any>;
  body?: Record<string, any>;
  requiresAuth?: boolean;
  headers?: Record<string, string>;
};

async function backendRequest<T>(
  method: 'GET' | 'POST' | 'DELETE',
  path: string,
  options: BackendOptions = {},
  mapResponse?: (payload: any) => T,
): Promise<T> {
  const endpoint = `${BASE_URL}${path.startsWith('/') ? path : `/${path}`}${queryString(options.params)}`;
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
    ...(options.headers ?? {}),
  };

  if (options.requiresAuth ?? true) {
    const token = getAuthToken();
    if (!token) throwBackendError(401, { message: 'Authentication required' });
    headers.Authorization = `Bearer ${token}`;
  }

  if (method === 'POST') bindIdempotencyKey(headers, options.body ?? {});

  const response = await apiFetch(endpoint, {
    method,
    headers,
    body: method === 'POST' ? JSON.stringify(options.body ?? {}) : undefined,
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

  if (!response.ok) throwBackendError(response.status, payload);
  return mapResponse ? mapResponse(payload) : (payload as T);
}

export function backendGet<T>(
  path: string,
  options?: { params?: Record<string, any>; requiresAuth?: boolean },
  mapResponse?: (payload: any) => T,
) {
  return backendRequest<T>('GET', path, options, mapResponse);
}

export function backendPost<T>(
  path: string,
  options?: { body?: Record<string, any>; requiresAuth?: boolean; headers?: Record<string, string> },
  mapResponse?: (payload: any) => T,
) {
  return backendRequest<T>('POST', path, options, mapResponse);
}

export function backendDelete<T>(
  path: string,
  options?: { requiresAuth?: boolean; headers?: Record<string, string> },
  mapResponse?: (payload: any) => T,
) {
  return backendRequest<T>('DELETE', path, options, mapResponse);
}
