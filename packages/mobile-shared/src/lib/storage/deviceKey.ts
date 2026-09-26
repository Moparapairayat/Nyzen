import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { authService } from '../api/auth';
import { canUseBiometrics } from '../device/biometrics';

/**
 * This phone's key for fingerprint login. The secret lives in the phone's keystore behind the
 * fingerprint: reading it needs a touch, and adding a new fingerprint to the phone voids it, so
 * nobody can add theirs and get in. Nothing else about the session is kept for it; the server
 * turns the secret into a fresh session, even after signing out.
 *
 * A small note beside it (not secret) says the key exists and whose it is, so the log-in screen
 * can greet its owner without asking for the fingerprint first.
 */

const SECRET_KEY = 'nyzen_device_secret_v1';
const NOTE_KEY = 'nyzen_device_note_v1';
/** Fingerprint login used to keep a whole session here, readable without a touch. */
const OLD_SESSION_KEY = 'biometric_state';

export type DeviceNote = { deviceId: string; firstName: string };

/** The fingerprint was never matched, or the sheet was closed. */
export class FingerprintCancelled extends Error {}

/** Fingerprints on the phone changed, or the key was removed elsewhere: turn it on again. */
export class DeviceKeyGone extends Error {}

function deviceName(): string {
  const model = String((Platform.constants as any)?.Model ?? '').trim();
  if (Platform.OS === 'ios') return 'iPhone';
  return model || 'Android phone';
}

async function readNote(): Promise<DeviceNote | null> {
  try {
    const raw = await SecureStore.getItemAsync(NOTE_KEY);
    const note = raw ? (JSON.parse(raw) as DeviceNote) : null;
    return note?.deviceId ? note : null;
  } catch {
    return null;
  }
}

async function clearLocal() {
  await SecureStore.deleteItemAsync(SECRET_KEY).catch(() => undefined);
  await SecureStore.deleteItemAsync(NOTE_KEY).catch(() => undefined);
}

export const deviceKey = {
  /** This phone can guard a secret with the fingerprint. */
  async isSupported(): Promise<boolean> {
    try {
      return SecureStore.canUseBiometricAuthentication() && (await canUseBiometrics());
    } catch {
      return false;
    }
  },

  /** Whether fingerprint login is on here, and for whom; never asks for the fingerprint. */
  note: readNote,

  /**
   * Turns fingerprint login on for this phone. Storing the secret asks for the fingerprint, which
   * is also the person's consent; if they back out, the server's half is removed again.
   */
  async enable(firstName: string): Promise<void> {
    const previous = await readNote();
    const response = await authService.enrollTrustedDevice({
      name: deviceName(),
      platform: Platform.OS === 'ios' ? 'ios' : 'android',
      device_id: previous?.deviceId,
    });
    const deviceId = response.data?.device_id ?? '';
    const secret = response.data?.secret ?? '';
    if (!deviceId || !secret) throw new Error('Fingerprint login couldn’t be turned on. Please try again.');
    try {
      await SecureStore.setItemAsync(SECRET_KEY, secret, {
        requireAuthentication: true,
        authenticationPrompt: 'Touch the sensor to turn on fingerprint login',
      });
    } catch {
      await authService.removeTrustedDevice(deviceId).catch(() => undefined);
      throw new FingerprintCancelled();
    }
    await SecureStore.setItemAsync(NOTE_KEY, JSON.stringify({ deviceId, firstName } satisfies DeviceNote));
  },

  /** Asks for the fingerprint and returns what logging in needs. */
  async unlock(reason: string): Promise<{ deviceId: string; secret: string }> {
    const note = await readNote();
    if (!note) throw new DeviceKeyGone();
    let secret: string | null = null;
    try {
      secret = await SecureStore.getItemAsync(SECRET_KEY, { requireAuthentication: true, authenticationPrompt: reason });
    } catch (error: any) {
      // A key voided by a new fingerprint can't be read again; anything else was a cancel.
      if (/invalidat|permanently|not.*found|decrypt/i.test(String(error?.message ?? ''))) {
        await clearLocal();
        throw new DeviceKeyGone();
      }
      throw new FingerprintCancelled();
    }
    if (!secret) {
      await clearLocal();
      throw new DeviceKeyGone();
    }
    return { deviceId: note.deviceId, secret };
  },

  /** Turns it off here, and on the server when reachable. */
  async disable(): Promise<void> {
    const note = await readNote();
    await clearLocal();
    if (note) await authService.removeTrustedDevice(note.deviceId).catch(() => undefined);
  },

  /** The server no longer knows this key (removed in Security, or the password changed). */
  forgetLocally: clearLocal,

  /** Removes the session the old fingerprint login kept, which needed no touch to read. */
  async dropOldSession(): Promise<void> {
    await SecureStore.deleteItemAsync(OLD_SESSION_KEY).catch(() => undefined);
  },
};
