import { Appearance, Platform } from 'react-native';

export type ThemeMode = 'light' | 'dark' | 'system';

// Brand: "Midnight Jade" — a calm jade primary on near-white neutrals, midnight
// for depth and gold for premium moments. Text colours meet WCAG AA (4.5:1) on
// their backgrounds; success is a true green so it never reads as the brand.
export const lightColors = {
  background: '#F4F7F6',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF3F2',
  card: '#FFFFFF',
  primary: '#007A6C',
  primaryDark: '#005A50',
  primaryLight: '#14B8A0',
  primarySoft: '#E0F2EE',
  secondary: '#0A1A1F',
  accent: '#E8B65A',
  accentSoft: '#FBF1DC',
  text: '#0E1B1F',
  body: '#46565A',
  muted: '#66757A',
  border: '#DDE6E4',
  borderLight: '#EBF1EF',
  success: '#15803D',
  warning: '#B45309',
  danger: '#DC2626',
  info: '#2563EB',
  backdrop: 'rgba(6,18,20,0.5)',
  black: '#000000',
  white: '#FFFFFF',
};

export const darkColors = {
  background: '#071214',
  surface: '#0E1C1F',
  surfaceAlt: '#132528',
  card: '#0E1C1F',
  primary: '#12A08A',
  primaryDark: '#0B7A6A',
  primaryLight: '#5EDCC4',
  primarySoft: '#12302F',
  secondary: '#E6F4F1',
  accent: '#F0C674',
  accentSoft: '#3A2F17',
  text: '#EAF4F2',
  body: '#A9BDBA',
  muted: '#7F9592',
  border: '#1E3538',
  borderLight: '#162A2D',
  success: '#34D399',
  warning: '#FBBF24',
  danger: '#F87171',
  info: '#60A5FA',
  backdrop: 'rgba(0,6,8,0.74)',
  black: '#000000',
  white: '#FFFFFF',
};

// The sign-in flow always wears the midnight jade of the splash and onboarding,
// whatever theme the app itself is in.
export const authColors: typeof lightColors = {
  ...darkColors,
  background: '#021A17',
  surface: '#0A2B26',
  surfaceAlt: '#0E352F',
  card: '#0A2B26',
  primary: '#14B8A0',
  primaryDark: '#5EDCC4',
  primaryLight: '#5EDCC4',
  primarySoft: 'rgba(20,184,160,0.16)',
  text: '#FFFFFF',
  body: 'rgba(234,244,242,0.78)',
  muted: 'rgba(234,244,242,0.55)',
  border: 'rgba(255,255,255,0.16)',
  borderLight: 'rgba(255,255,255,0.10)',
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
  gradient1: ['#01443D', '#007A6C'],
  gradient2: ['#007A6C', '#14A58E'],
  gradient3: ['#0A2A2B', '#00695D'],
  gradient4: ['#0A1A1F', '#005A50'],
  gradient5: ['#005F54', '#1FB39A'],
  gradient6: ['#0B5F57', '#2E9C8C'],
  gradient7: ['#0E4F4A', '#3A8F84'],
  gradient8: ['#0A1A1F', '#12302F'],
} as const;

export const lightGradients = {
  brand: ['#01443D', '#007A6C', '#14A58E'],
  brandSoft: [...brandGradientPalette.gradient8],
  // Full-bleed Home header: midnight at the top, brightening towards the sheet.
  hero: ['#021A17', '#014A41', '#00705F'],
};

export const darkGradients = {
  brand: ['#0A1F22', '#005F54', '#0E8C79'],
  brandSoft: ['#0A1A1F', '#12302F'],
  hero: ['#010B0A', '#023730', '#045A4F'],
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
