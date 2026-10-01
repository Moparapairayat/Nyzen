import { getAuthToken } from './sessionHolder';
import { apiBaseOf, renewSession } from './sessionRenewal';
import { deviceHeaders } from '../device/deviceIdentity';

/**
 * `fetch` for the API: every request says which phone it's from, so the device list and
 * sign-outs work per phone, and an expired session is renewed once and the request sent again.
 */
export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  const identity = await deviceHeaders();
  const headers = new Headers(init?.headers);
  for (const [name, value] of Object.entries(identity)) {
    if (!headers.has(name)) headers.set(name, value);
  }
  const response = await fetch(input, { ...init, headers });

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
