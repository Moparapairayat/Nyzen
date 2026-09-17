import type { VirtualCardPalette } from './VirtualCardView';

export type CardPreviewTheme =
  | 'nebula'
  | 'midnight'
  | 'ocean'
  | 'sunset'
  | 'islamic'
  | 'emerald';

export const cardThemeOptions: {
  id: CardPreviewTheme;
  label: string;
  colors: [string, string];
}[] = [
  { id: 'nebula', label: 'Astra', colors: ['#1A1E2D', '#6B56E9'] },
  { id: 'midnight', label: 'Orbit', colors: ['#181B24', '#5E677C'] },
  { id: 'ocean', label: 'Aqua', colors: ['#0F2A3B', '#4AC6A8'] },
  { id: 'sunset', label: 'Solar', colors: ['#3B1630', '#F3A963'] },
  { id: 'islamic', label: 'Royal', colors: ['#0A3D31', '#D4B46A'] },
  { id: 'emerald', label: 'Mint', colors: ['#123826', '#8EE3B4'] },
];

export function mapThemeFromApi(theme: string | undefined | null): CardPreviewTheme {
  const normalized = String(theme ?? '')
    .trim()
    .toLowerCase();

  if (
    normalized === 'nebula'
    || normalized === 'midnight'
    || normalized === 'ocean'
    || normalized === 'sunset'
    || normalized === 'islamic'
    || normalized === 'emerald'
  ) {
    return normalized;
  }

  return 'nebula';
}

export function mapThemeToPalette(theme: CardPreviewTheme): VirtualCardPalette {
  return theme;
}
