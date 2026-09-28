import type { Session } from '../storage/secureStore';
import { getActiveSession, setActiveSession } from './sessionHolder';

/**
 * A session token lasts an hour. When the server says it has expired, the refresh token (used
 * once, good for 30 days) buys a new pair, and the request goes again, without the person noticing.
 * However many requests hit the expiry together, only one renewal is made.
 */

type Listener = (session: Session) => void;
const listeners = new Set<Listener>();
let inflight: Promise<string | null> | null = null;

/** The auth provider listens, to keep its state and the saved session in step. */
export function onSessionRenewed(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A fresh token, or null if the session can't be renewed (then the person has to log in). */
export function renewSession(apiBase: string, extraHeaders: Record<string, string>): Promise<string | null> {
  inflight ??= (async () => {
    const current = getActiveSession();
    const refreshToken = String(current?.refreshToken ?? '').trim();
    if (!current || !refreshToken) return null;
    try {
      const response = await fetch(`${apiBase}/auth/refresh`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...extraHeaders },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!response.ok) return null;
      const data = await response.json();
      const token = String(data?.access_token ?? data?.token ?? '').trim();
      if (!token) return null;
      const next: Session = { ...current, token, refreshToken: String(data?.refresh_token ?? refreshToken) };
      setActiveSession(next);
      listeners.forEach((listener) => listener(next));
      return token;
    } catch {
      return null;
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

/** The part of a request URL up to the API version: https://api.nyzen.one/api/v1 */
export function apiBaseOf(url: string): string | null {
  const match = url.match(/^(.*?\/api\/v\d+)(?:\/|$)/i);
  return match ? match[1] : null;
}
