import type { CardFaceName } from '../../../ui/CardFace';
import type { } from './VirtualCardView';

export type CardPreviewTheme = 'nebula' | 'sunset' | 'signature' | 'pulse' | 'marble' | 'aurora';

/** The designs a customer can pick, in picker order; the first is the default. */
export const cardDesigns: { id: CardPreviewTheme; label: string; face: CardFaceName }[] = [
  { id: 'nebula', label: 'Jade', face: 'jade' },
  { id: 'sunset', label: 'Bordeaux', face: 'burgundy' },
  { id: 'signature', label: 'Signature', face: 'signature' },
  { id: 'pulse', label: 'Pulse', face: 'pulse' },
  { id: 'marble', label: 'Marble', face: 'marble' },
  { id: 'aurora', label: 'Aurora', face: 'aurora' },
];

const KNOWN_THEMES = new Set<string>(cardDesigns.map((design) => design.id));

export function isCardTheme(theme: unknown): theme is CardPreviewTheme {
  return KNOWN_THEMES.has(
    String(theme ?? '')
      .trim()
      .toLowerCase(),
  );
}

export function mapThemeFromApi(theme: string | undefined | null): CardPreviewTheme {
  const normalized = String(theme ?? '')
    .trim()
    .toLowerCase();
  return isCardTheme(normalized) ? normalized : 'nebula';
}

export function cardDesignLabel(theme: CardPreviewTheme): string {
  return cardDesigns.find((design) => design.id === theme)?.label ?? 'Jade';
}

export function faceForTheme(theme: CardPreviewTheme): CardFaceName {
  return cardDesigns.find((design) => design.id === theme)?.face ?? 'jade';
}

/**
 * The design a card is shown in everywhere. Cards issued before designs were
 * saved get one picked from their id, so a card looks the same on every screen.
 */
export function themeForCard(
  raw: { theme?: unknown; id?: unknown; card_id?: unknown } | null | undefined,
): CardPreviewTheme {
  if (isCardTheme(raw?.theme)) return String(raw?.theme).trim().toLowerCase() as CardPreviewTheme;
  const key = String(raw?.card_id ?? raw?.id ?? '');
  let hash = 0;
  for (let index = 0; index < key.length; index += 1) {
    hash = (hash * 31 + key.charCodeAt(index)) >>> 0;
  }
  return cardDesigns[hash % cardDesigns.length].id;
}

/** What a new virtual card costs today: a one-off fee plus a first top-up that stays on the card. */
export const CARD_ISSUE_FEE = 10;
export const CARD_FIRST_TOP_UP = 5;

/** The card partner's top-up fee, passed on: used until the server's own figures arrive. */
export const CARD_FUND_FEE = { fixed: 1.9, percent: 1.9 };

/** The fee on topping a card up by an amount, to the cent. */
export function cardFundFee(amount: number, fee: { fixed: number; percent: number } = CARD_FUND_FEE): number {
  if (!(amount > 0)) return 0;
  return Math.round((fee.fixed + (amount * fee.percent) / 100) * 100) / 100;
}

export type CardNetwork = 'visa' | 'mastercard';

export const cardNetworks: { id: CardNetwork; label: string }[] = [
  { id: 'visa', label: 'Visa' },
  { id: 'mastercard', label: 'Mastercard' },
];

export function networkFromApi(value: unknown): CardNetwork {
  return String(value ?? '')
    .toLowerCase()
    .includes('master')
    ? 'mastercard'
    : 'visa';
}

/** The networks the server offers; an older server that says nothing offers Visa. */
export function availableNetworksFromApi(value: unknown): CardNetwork[] {
  if (!Array.isArray(value)) return ['visa'];
  const networks = cardNetworks.map((network) => network.id).filter((id) => value.map(String).includes(id));
  return networks.length ? networks : ['visa'];
}
