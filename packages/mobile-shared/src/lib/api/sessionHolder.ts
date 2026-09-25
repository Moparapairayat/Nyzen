import type { Session } from '../storage/secureStore';

/**
 * Module-scoped holder for the active session.
 *
 * The API layer needs the bearer token without importing React context, and the
 * auth provider owns the session lifecycle. Keeping it here — rather than on
 * `globalThis` — means only these accessors can mutate it, and the token never
 * sits on a globally reachable object.
 */
let activeSession: Session | null = null;

export function setActiveSession(session: Session | null): void {
  activeSession = session ?? null;
}

export function getActiveSession(): Session | null {
  return activeSession;
}

export function getAuthToken(): string {
  return String(activeSession?.token ?? '').trim();
}
