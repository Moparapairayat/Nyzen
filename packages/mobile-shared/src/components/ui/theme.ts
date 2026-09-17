import { Appearance, Platform } from 'react-native';

export type ThemeMode = 'light' | 'dark' | 'system';

export const lightColors = {
  background: '#F8F5FF',
  surface: '#FFFFFF',
  surfaceAlt: '#F2EEFF',
  card: '#FFFFFF',
  primary: '#6A38C2',
  primaryDark: '#4B2A9A',
  primaryLight: '#A66BFF',
  primarySoft: '#ECE4FF',
  secondary: '#241A45',
  text: '#211A3D',
  body: '#5F587A',
  muted: '#8B84A7',
  border: '#E2DCF5',
  borderLight: '#EEE9FB',
  success: '#2BB673',
  warning: '#C88E2F',
  danger: '#E45858',
  info: '#5A6CFF',
  backdrop: 'rgba(15,23,42,0.45)',
  black: '#000000',
  white: '#FFFFFF',
};

export const darkColors = {
  background: '#0B0D1A',
  surface: '#151733',
  surfaceAlt: '#1B1E42',
  card: '#151733',
  primary: '#8E44FF',
  primaryDark: '#6B2FCF',
  primaryLight: '#B684FF',
  primarySoft: '#2A2150',
  secondary: '#F1EBFF',
  text: '#F4EFFF',
  body: '#C0B6DA',
  muted: '#948BB3',
  border: '#332C58',
  borderLight: '#261F45',
  success: '#35C88A',
  warning: '#E1B35A',
  danger: '#F07B7B',
  info: '#8EA0FF',
  backdrop: 'rgba(2,8,16,0.74)',
  black: '#000000',
  white: '#FFFFFF',
};

const themeMode = (globalThis as any).__nyzenThemeMode as ThemeMode | undefined;
const resolvedMode =
  themeMode === 'light' || themeMode === 'dark'
    ? themeMode
    : Appearance.getColorScheme() === 'dark'
      ? 'dark'
      : 'light';

export const isDark = resolvedMode === 'dark';
export const colors = isDark ? darkColors : lightColors;

export const spacing = {
  xxs: 2,
  xs: 4,
  s: 8,
  m: 16,
  l: 24,
  xl: 32,
  xxl: 40,
};

export const radius = {
  s: 8,
  m: 12,
  l: 16,
  xl: 20,
  max: 999,
};

export const brandGradientPalette = {
  gradient1: ['#3F2B96', '#5A3DCC'],
  gradient2: ['#5A3DCC', '#8E44FF'],
  gradient3: ['#3B46A8', '#6A38C2'],
  gradient4: ['#26205A', '#4B2A9A'],
  gradient5: ['#4A63D6', '#6E7CFF'],
  gradient6: ['#5C42BD', '#8B6CE6'],
  gradient7: ['#4F3CB1', '#7E65E8'],
  gradient8: ['#1D1C47', '#302C66'],
} as const;

export const lightGradients = {
  brand: ['#5A3DCC', '#6A38C2', '#8E44FF'],
  brandSoft: [...brandGradientPalette.gradient8],
};

export const darkGradients = {
  brand: ['#3F2B96', '#5A3DCC', '#8E44FF'],
  brandSoft: ['#1D1C47', '#302C66'],
};

export const gradients = isDark ? darkGradients : lightGradients;

export const fonts = {
  // Albert Sans is intermittently clipped on some Android builds.
  // Use native Android font families for stable full-text rendering.
  regular: Platform.OS === 'android' ? 'sans-serif' : 'AlbertSans-Regular',
  bold: Platform.OS === 'android' ? 'sans-serif-medium' : 'AlbertSans-Bold',
  light: Platform.OS === 'android' ? 'sans-serif-light' : 'AlbertSans-Light',
  italic: Platform.OS === 'android' ? 'sans-serif' : 'AlbertSans-Italic',
};

export const lightShadows = {
  soft: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  lift: {
    shadowColor: '#0F172A',
    shadowOpacity: 0.16,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
};

export const darkShadows = {
  soft: {
    shadowColor: '#000000',
    shadowOpacity: 0.32,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  lift: {
    shadowColor: '#000000',
    shadowOpacity: 0.42,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 6,
  },
};

export const shadows = isDark ? darkShadows : lightShadows;

export type ThemeColors = typeof lightColors;
export type ThemeGradients = typeof lightGradients;
export type ThemeShadows = typeof lightShadows;
