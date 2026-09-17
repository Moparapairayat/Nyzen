import * as SecureStore from 'expo-secure-store';
import type { Session } from './secureStore';

type BiometricState = {
  enabled: boolean;
  session?: Session | null;
};

const BIOMETRIC_KEY = 'biometric_state';

async function readState(): Promise<BiometricState> {
  const raw = await SecureStore.getItemAsync(BIOMETRIC_KEY);
  if (!raw) return { enabled: false };
  try {
    const parsed = JSON.parse(raw) as BiometricState;
    return { enabled: Boolean(parsed.enabled), session: parsed.session ?? null };
  } catch {
    return { enabled: false };
  }
}

async function writeState(state: BiometricState) {
  await SecureStore.setItemAsync(BIOMETRIC_KEY, JSON.stringify(state));
}

export const biometricStore = {
  async get() {
    return readState();
  },
  async enable(session?: Session | null) {
    const current = await readState();
    await writeState({ enabled: true, session: session ?? current.session ?? null });
  },
  async disable() {
    await writeState({ enabled: false, session: null });
  },
  async updateSession(session: Session) {
    const current = await readState();
    if (!current.enabled) return;
    await writeState({ enabled: true, session });
  },
  async clearSession() {
    const current = await readState();
    if (!current.enabled) return;
    await writeState({ enabled: current.enabled, session: null });
  },
};
