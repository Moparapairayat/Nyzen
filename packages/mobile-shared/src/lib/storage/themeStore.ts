import * as SecureStore from 'expo-secure-store';
import { Appearance } from 'react-native';

export type ThemeMode = 'light' | 'dark' | 'system';

const THEME_KEY = 'theme_mode';
const listeners = new Set<() => void>();

export function getThemeModeSnapshot(): ThemeMode {
  return ((globalThis as any).__nyzenThemeMode as ThemeMode | undefined) ?? 'system';
}

export function subscribeThemeMode(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The chosen mode and what it comes out as now: changes when either does. */
export function getThemeSnapshot(): string {
  const mode = getThemeModeSnapshot();
  return `${mode}:${resolveThemeMode(mode)}`;
}

// "System" follows the phone as it switches, not only when the app starts.
Appearance.addChangeListener(() => notifyThemeMode());

function notifyThemeMode() {
  listeners.forEach((listener) => listener());
}

export async function getThemeMode(): Promise<ThemeMode | null> {
  const raw = await SecureStore.getItemAsync(THEME_KEY);
  if (raw === 'light' || raw === 'dark' || raw === 'system') {
    return raw;
  }
  return null;
}

export async function setThemeMode(mode: ThemeMode) {
  await SecureStore.setItemAsync(THEME_KEY, mode);
}

export function resolveThemeMode(mode?: ThemeMode | null): 'light' | 'dark' {
  if (!mode || mode === 'system') {
    return Appearance.getColorScheme() === 'dark' ? 'dark' : 'light';
  }
  return mode;
}

export async function applyThemeMode(mode: ThemeMode) {
  await setThemeMode(mode);
  (globalThis as any).__nyzenThemeMode = mode;
  // The native side wears the same theme, so alerts, pickers and keyboards match the app.
  try {
    Appearance.setColorScheme(mode === 'system' ? 'unspecified' : mode);
  } catch {
    // Older native builds without it just keep following the phone.
  }
  notifyThemeMode();
}
