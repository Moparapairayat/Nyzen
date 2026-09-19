import React, { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import {
  getThemeModeSnapshot,
  resolveThemeMode,
  subscribeThemeMode,
  ThemeMode,
} from '../services/themeStore';
import {
  authColors,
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
  /** True inside the sign-in flow, which has its own look. */
  auth: boolean;
  colors: typeof lightColors;
  gradients: typeof lightGradients;
  shadows: typeof lightShadows;
};

const AuthThemeContext = createContext(false);

/** Everything inside renders in the sign-in flow's midnight jade. */
export function AuthTheme({ children }: { children?: React.ReactNode }) {
  return React.createElement(AuthThemeContext.Provider, { value: true }, children);
}

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribeThemeMode, getThemeModeSnapshot, getThemeModeSnapshot);
}

export function useTheme(): ThemeTokens {
  const mode = useThemeMode();
  const auth = useContext(AuthThemeContext);
  const resolved = auth ? 'dark' : resolveThemeMode(mode);

  return useMemo(
    () => ({
      mode,
      resolved,
      isDark: resolved === 'dark',
      auth,
      colors: auth ? authColors : resolved === 'dark' ? darkColors : lightColors,
      gradients: resolved === 'dark' ? darkGradients : lightGradients,
      shadows: resolved === 'dark' ? darkShadows : lightShadows,
    }),
    [auth, mode, resolved],
  );
}
