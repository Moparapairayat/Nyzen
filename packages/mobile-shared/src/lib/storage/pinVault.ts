import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import { canUseBiometrics } from '../device/biometrics';

// The transaction PIN, kept in the phone's keystore behind the fingerprint. A fingerprint then
// unlocks the real PIN, which is sent as if typed, so every PIN-protected action accepts it and
// the server never has to trust a "fingerprint said yes" flag.
const PIN_KEY = 'txn_pin_vault_v1';
const PREF_KEY = 'txn_pin_vault_pref_v1';

/** on: fingerprint approves · off: the user said no · ask: not decided yet */
export type VaultPreference = 'on' | 'off' | 'ask';

let preference: VaultPreference = 'ask';
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const offerListeners = new Set<(pin: string) => void>();

SecureStore.getItemAsync(PREF_KEY)
  .then((value) => {
    if (value === 'on' || value === 'off') preference = value;
    notify();
  })
  .catch(() => undefined);

const setPreference = (next: VaultPreference) => {
  preference = next;
  notify();
  SecureStore.setItemAsync(PREF_KEY, next).catch(() => undefined);
};

export const pinVault = {
  /** The phone has a fingerprint (or face) enrolled and the keystore can guard a value with it. */
  async isSupported(): Promise<boolean> {
    try {
      return SecureStore.canUseBiometricAuthentication() && (await canUseBiometrics());
    } catch {
      return false;
    }
  },

  preference(): VaultPreference {
    return preference;
  },

  /** Keeps the PIN behind the fingerprint; the phone may ask for a touch to lock it in. */
  async save(pin: string): Promise<boolean> {
    try {
      await SecureStore.setItemAsync(PIN_KEY, pin, {
        requireAuthentication: true,
        authenticationPrompt: 'Confirm to approve payments with your fingerprint',
      });
      setPreference('on');
      return true;
    } catch {
      return false;
    }
  },

  /** Asks for the fingerprint and returns the PIN, or null if cancelled, failed or not set. */
  async unlock(reason: string): Promise<string | null> {
    if (preference !== 'on') return null;
    try {
      const value = await SecureStore.getItemAsync(PIN_KEY, {
        requireAuthentication: true,
        authenticationPrompt: reason,
      });
      return value || null;
    } catch {
      return null;
    }
  },

  /** Forgets the stored PIN, e.g. after it changed; the next correct PIN can be saved again. */
  async forget(keepPreference = true) {
    await SecureStore.deleteItemAsync(PIN_KEY).catch(() => undefined);
    setPreference(keepPreference && preference === 'on' ? 'ask' : 'off');
  },

  decline() {
    setPreference('off');
  },

  /** Asks, in the app's own sheet, whether to approve with the fingerprint from now on. */
  offer(pin: string) {
    offerListeners.forEach((listener) => listener(pin));
  },

  /** The offer sheet listens here; it lives at the app's root so it outlives the screen that asked. */
  onOffer(listener: (pin: string) => void) {
    offerListeners.add(listener);
    return () => {
      offerListeners.delete(listener);
    };
  },

  /** Lets the user opt back in from settings; the next correct PIN is saved. */
  allow() {
    if (preference !== 'on') setPreference('ask');
  },
};

/** The vault preference, kept in step across screens. */
export function useVaultPreference(): VaultPreference {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => preference,
    () => preference,
  );
}
