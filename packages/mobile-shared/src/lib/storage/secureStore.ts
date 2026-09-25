import * as SecureStore from 'expo-secure-store';

export type Role = 'user' | 'merchant';
export type AuthStage = 'mobile' | 'profile' | 'kyc' | 'ready';

export type Session = {
  token: string;
  refreshToken?: string;
  tokenType?: string;
  role: Role;
  stage?: AuthStage;
  user: {
    id: string | number;
    name?: string;
    email?: string;
    role?: Role;
    [key: string]: any;
  };
};

const SESSION_KEY = 'session';

function isSession(value: unknown): value is Session {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Session>;
  return typeof candidate.token === 'string' && !!candidate.user;
}

export const sessionStore = {
  // A corrupt or partially written entry must never block app launch: fall back
  // to signed-out rather than throwing out of the auth bootstrap.
  async get(): Promise<Session | null> {
    let raw: string | null = null;
    try {
      raw = await SecureStore.getItemAsync(SESSION_KEY);
    } catch {
      return null;
    }
    if (!raw) return null;

    try {
      const parsed = JSON.parse(raw);
      if (!isSession(parsed)) {
        await sessionStore.clear();
        return null;
      }
      return parsed;
    } catch {
      await sessionStore.clear();
      return null;
    }
  },
  async set(session: Session) {
    try {
      await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
    } catch {
      // Storage failures must not break an otherwise successful sign-in; the
      // session stays valid in memory for this app run.
    }
  },
  async clear() {
    try {
      await SecureStore.deleteItemAsync(SESSION_KEY);
    } catch {
      // Nothing actionable if the entry cannot be removed.
    }
  },
};
