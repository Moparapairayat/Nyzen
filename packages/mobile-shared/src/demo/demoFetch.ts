import { getAuthToken } from '../lib/api/sessionHolder';
import { apiBaseOf, renewSession } from '../lib/api/sessionRenewal';
import { deviceHeaders } from '../lib/device/deviceIdentity';
import { handleDemoRequest } from './demoBackend';

/**
 * Demo mode lets the app run end to end without a backend, for UI/UX work.
 *
 * It is on only when BOTH hold:
 *   - this is a development build (`__DEV__`), and
 *   - EXPO_PUBLIC_DEMO_MODE=true is set in apps/user/.env.
 * A release build can never serve demo data, whatever the env file says.
 */
export const isDemoMode = __DEV__ && process.env.EXPO_PUBLIC_DEMO_MODE === 'true';

// Small delay so loading states and spinners stay visible while designing.
const DEMO_LATENCY_MS = 250;

function splitUrl(url: string): { path: string; params: Record<string, string> } {
  const withoutOrigin = url.replace(/^https?:\/\/[^/]+/i, '');
  const [rawPath, rawQuery = ''] = withoutOrigin.split('?');
  // Base URLs end in /api/v1; the demo handlers match on the route after it.
  const path = rawPath.replace(/^\/api\/v\d+/, '') || '/';

  const params: Record<string, string> = {};
  for (const pair of rawQuery.split('&')) {
    if (!pair) continue;
    const [key, value = ''] = pair.split('=');
    params[decodeURIComponent(key)] = decodeURIComponent(value.replace(/\+/g, ' '));
  }
  return { path, params };
}

function parseBody(body: unknown): Record<string, any> {
  if (typeof body !== 'string' || !body) return {};
  try {
    const parsed = JSON.parse(body);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function jsonResponse(status: number, payload: unknown): Response {
  return new Response(JSON.stringify(payload ?? {}), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

/**
 * Drop-in replacement for `fetch` used by the API layer. Outside demo mode it is
 * exactly `fetch`; in demo mode it answers from the in-memory demo backend.
 */
export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  if (!isDemoMode) {
    // Every request says which phone it's from, so the device list and sign-outs work per phone.
    const identity = await deviceHeaders();
    const headers = new Headers(init?.headers);
    for (const [name, value] of Object.entries(identity)) {
      if (!headers.has(name)) headers.set(name, value);
    }
    const response = await fetch(input, { ...init, headers });

    // An expired session: renew it once and send the request again.
    const sentToken = (headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
    const base = apiBaseOf(input);
    if (response.status !== 401 || !sentToken || !base || /\/auth\/(refresh|logout)\b/.test(input)) {
      return response;
    }
    // Another request may have renewed it already; otherwise renew it now.
    const current = getAuthToken();
    const token = current && current !== sentToken ? current : await renewSession(base, identity);
    if (!token) return response;
    headers.set('Authorization', `Bearer ${token}`);
    return fetch(input, { ...init, headers });
  }

  const method = String(init?.method ?? 'GET').toUpperCase();
  const { path, params } = splitUrl(input);
  const body = parseBody(init?.body);

  await new Promise((resolve) => setTimeout(resolve, DEMO_LATENCY_MS));

  try {
    const verb = method === 'GET' || method === 'DELETE' ? method : 'POST';
    const result = handleDemoRequest(verb, path, verb === 'GET' ? params : {}, body);
    return jsonResponse(200, result?.data ?? {});
  } catch (error: any) {
    const status = Number(error?.response?.status ?? 500);
    const payload = error?.response?.data ?? { message: [String(error?.message ?? 'Demo error')] };
    return jsonResponse(status, payload);
  }
}
