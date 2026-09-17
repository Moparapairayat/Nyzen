import * as SecureStore from 'expo-secure-store';

export type LanguageCode = 'en' | 'bn';

const LANGUAGE_KEY = 'language_code';
const allowedLanguages: LanguageCode[] = ['en', 'bn'];
const listeners = new Set<() => void>();

export function resolveLanguage(code?: string | null): LanguageCode {
  const normalized = String(code ?? '')
    .trim()
    .toLowerCase();
  if (allowedLanguages.includes(normalized as LanguageCode)) {
    return normalized as LanguageCode;
  }
  return 'en';
}

export function getLanguageSnapshot(): LanguageCode {
  return resolveLanguage((globalThis as any).__nyzenLanguage as string | undefined);
}

export function subscribeLanguage(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifyLanguage() {
  listeners.forEach((listener) => listener());
}

export async function getLanguage(): Promise<LanguageCode | null> {
  const raw = await SecureStore.getItemAsync(LANGUAGE_KEY);
  if (raw && allowedLanguages.includes(raw as LanguageCode)) {
    return raw as LanguageCode;
  }
  return null;
}

export async function setLanguage(code: LanguageCode) {
  await SecureStore.setItemAsync(LANGUAGE_KEY, resolveLanguage(code));
}

export async function applyLanguage(code: LanguageCode) {
  const resolved = resolveLanguage(code);
  (globalThis as any).__nyzenLanguage = resolved;
  notifyLanguage();
  await setLanguage(resolved);
}
