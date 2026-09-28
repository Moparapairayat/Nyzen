import { Platform } from 'react-native';

/**
 * Who this phone is, sent with every request so the account's device list can tell phones apart
 * and signing one out ends everything on it. The install ID is random, made once per install and
 * kept on the phone; it says nothing about the person.
 */

const INSTALL_KEY = 'nyzen.install_id';

let secureStore: any = null;
try {
  secureStore = require('expo-secure-store');
} catch {
  secureStore = null;
}

let cached: string | null = null;
let loading: Promise<string> | null = null;

function randomId(): string {
  const bytes = new Uint8Array(16);
  const crypto = (globalThis as any).crypto;
  if (crypto?.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** This install's ID, created the first time it's asked for. */
export function getInstallId(): Promise<string> {
  if (cached) return Promise.resolve(cached);
  loading ??= (async () => {
    let id = '';
    try {
      id = String((await secureStore?.getItemAsync?.(INSTALL_KEY)) ?? '');
    } catch {
      id = '';
    }
    if (!/^[a-f0-9]{32}$/.test(id)) {
      id = randomId();
      try {
        await secureStore?.setItemAsync?.(INSTALL_KEY, id);
      } catch {
        // Still usable for this run; a new one is made next time.
      }
    }
    cached = id;
    return id;
  })();
  return loading;
}

/** "Samsung SM-A546E", "iPhone", or the platform when the phone doesn't say. */
export function getDeviceName(): string {
  const constants = (Platform as any).constants ?? {};
  if (Platform.OS === 'android') {
    const brand = String(constants.Manufacturer ?? constants.Brand ?? '').trim();
    const model = String(constants.Model ?? '').trim();
    const named = [brand && brand[0].toUpperCase() + brand.slice(1), model]
      .filter(Boolean)
      .join(' ')
      .trim();
    return named || 'Android phone';
  }
  if (Platform.OS === 'ios') return Platform.isPad ? 'iPad' : 'iPhone';
  return 'Web browser';
}

/** The headers every request carries. */
export async function deviceHeaders(): Promise<Record<string, string>> {
  return {
    'X-Install-Id': await getInstallId(),
    'X-Device-Name': getDeviceName().slice(0, 120),
    'X-Platform': Platform.OS,
  };
}
