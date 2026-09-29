import React, { createContext, useContext, useMemo, useSyncExternalStore } from 'react';
import { getThemeSnapshot, subscribeThemeMode, ThemeMode } from '../storage/themeStore';
import {
  authColors,
  darkColors,
  lightColors,
  darkGradients,
  lightGradients,
  darkShadows,
  lightShadows,
} from '../../ui/theme';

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

function useThemeSnapshot(): [ThemeMode, 'light' | 'dark'] {
  const snapshot = useSyncExternalStore(subscribeThemeMode, getThemeSnapshot, getThemeSnapshot);
  const [mode, resolved] = snapshot.split(':') as [ThemeMode, 'light' | 'dark'];
  return [mode, resolved];
}

export function useThemeMode(): ThemeMode {
  return useThemeSnapshot()[0];
}

export function useTheme(): ThemeTokens {
  const [mode, system] = useThemeSnapshot();
  const auth = useContext(AuthThemeContext);
  const resolved = auth ? 'dark' : system;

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
