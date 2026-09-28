import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';

/**
 * App lock: after NyZen has been in the background for a while, it opens behind the phone's
 * fingerprint, face or screen lock. On by default, locking after a minute away.
 */

const PREF_KEY = 'app_lock_pref_v1';

/** Seconds in the background before the app locks. */
export const LOCK_AFTER_OPTIONS = [0, 60, 300] as const;
export type LockAfter = (typeof LOCK_AFTER_OPTIONS)[number];

export type AppLockPreference = { enabled: boolean; after: LockAfter };

let preference: AppLockPreference = { enabled: true, after: 60 };
let loaded = false;
let unlockedAt = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

SecureStore.getItemAsync(PREF_KEY)
  .then((value) => {
    const parsed = value ? JSON.parse(value) : null;
    if (parsed && typeof parsed.enabled === 'boolean') {
      preference = {
        enabled: parsed.enabled,
        after: (LOCK_AFTER_OPTIONS as readonly number[]).includes(parsed.after) ? parsed.after : 60,
      };
    }
  })
  .catch(() => undefined)
  .finally(() => {
    loaded = true;
    notify();
  });

export const appLock = {
  preference(): AppLockPreference {
    return preference;
  },

  isLoaded(): boolean {
    return loaded;
  },

  set(next: Partial<AppLockPreference>) {
    preference = { ...preference, ...next };
    notify();
    SecureStore.setItemAsync(PREF_KEY, JSON.stringify(preference)).catch(() => undefined);
  },

  /** The phone has something to unlock with: a fingerprint, a face, or at least a screen lock. */
  async isSupported(): Promise<boolean> {
    try {
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      return level !== LocalAuthentication.SecurityLevel.NONE;
    } catch {
      return false;
    }
  },

  /** Someone just proved it's them (signed in, or unlocked): don't ask again straight away. */
  noteUnlocked() {
    unlockedAt = Date.now();
  },

  unlockedRecently(withinMs = 30_000): boolean {
    return Date.now() - unlockedAt < withinMs;
  },

  /** Asks for the fingerprint, face or the phone's own screen lock. */
  async unlock(): Promise<boolean> {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock NyZen',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });
      if (result.success) appLock.noteUnlocked();
      return result.success;
    } catch {
      return false;
    }
  },

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
};

export function useAppLockPreference(): AppLockPreference {
  return useSyncExternalStore(appLock.subscribe, appLock.preference, appLock.preference);
}

export function lockAfterLabel(after: LockAfter): string {
  if (after === 0) return 'Immediately';
  return after === 60 ? 'After 1 minute' : 'After 5 minutes';
}
