import { useMemo, useSyncExternalStore } from 'react';
import {
  getThemeModeSnapshot,
  resolveThemeMode,
  subscribeThemeMode,
  ThemeMode,
} from '../services/themeStore';
import {
  darkColors,
  lightColors,
  darkGradients,
  lightGradients,
  darkShadows,
  lightShadows,
} from '../components/ui/theme';

export type ThemeTokens = {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  isDark: boolean;
  colors: typeof lightColors;
  gradients: typeof lightGradients;
  shadows: typeof lightShadows;
};

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribeThemeMode, getThemeModeSnapshot, getThemeModeSnapshot);
}

export function useTheme(): ThemeTokens {
  const mode = useThemeMode();
  const resolved = resolveThemeMode(mode);

  return useMemo(
    () => ({
      mode,
      resolved,
      isDark: resolved === 'dark',
      colors: resolved === 'dark' ? darkColors : lightColors,
      gradients: resolved === 'dark' ? darkGradients : lightGradients,
      shadows: resolved === 'dark' ? darkShadows : lightShadows,
    }),
    [mode, resolved],
  );
}
