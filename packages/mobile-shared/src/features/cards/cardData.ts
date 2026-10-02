// One reading of a card from the API, one cache for the card list, and one way to refresh
// everything a card change touches. Every card screen builds on these.
import type { QueryClient } from '@tanstack/react-query';
import { cardsApi } from './api';
import { themeForCard } from './components/cardTheme';

export type Card = {
  id: string;
  cardId: string;
  name: string;
  holderName: string;
  last4: string;
  balance: number;
  currency: string;
  brand: 'visa' | 'mastercard';
  kind: string;
  /** False for a one-time card: loaded once, never topped up. */
  reloadable: boolean;
  formFactor: 'Virtual' | 'Physical';
  status: string;
  frozen: boolean;
  validFrom: string;
  validThru: string;
  theme: ReturnType<typeof themeForCard>;
  controls: { freeze_card: boolean; online_enabled: boolean };
  issuedAt?: string;
  providerCardId?: string;
};

const statusOf = (raw: any) => String(raw?.status ?? raw?.provider_status ?? '').toLowerCase();

/** Cancelled and terminated cards are gone for good and never listed. */
export const isClosedCard = (raw: any) => /cancel|terminat/.test(statusOf(raw));

export function toCard(raw: any): Card {
  const status = statusOf(raw) || 'active';
  const controls =
    raw?.controls && typeof raw.controls === 'object' && !Array.isArray(raw.controls) ? raw.controls : {};
  const frozen = Boolean(controls.freeze_card) || /frozen|freeze/.test(status);
  const formFactor = String(raw?.form_factor ?? raw?.card_type ?? raw?.metadata?.form_factor ?? '').toLowerCase();
  return {
    id: String(raw?.id ?? raw?.card_id ?? ''),
    cardId: String(raw?.card_id ?? raw?.id ?? ''),
    name: String(raw?.name ?? raw?.card_name ?? '').trim() || 'NyZen Card',
    holderName: String(raw?.holder_name ?? '').trim() || 'NYZEN USER',
    last4: String(raw?.last4 ?? raw?.last_4 ?? '').slice(-4) || '0000',
    balance: Number(raw?.balance ?? 0) || 0,
    currency: String(raw?.currency ?? 'USD').toUpperCase(),
    brand: String(raw?.brand ?? raw?.type ?? 'visa')
      .toLowerCase()
      .includes('master')
      ? 'mastercard'
      : 'visa',
    kind: String(raw?.kind ?? 'Debit'),
    reloadable: raw?.reloadable !== false,
    formFactor: formFactor.includes('physical') ? 'Physical' : 'Virtual',
    status,
    frozen,
    validFrom: String(raw?.valid_from ?? '--/--'),
    validThru: String(raw?.valid_thru ?? '--/--'),
    theme: themeForCard(raw),
    controls: { freeze_card: frozen, online_enabled: controls.online_enabled !== false },
    issuedAt: String(raw?.created_at ?? raw?.issued_at ?? '').trim() || undefined,
    providerCardId: String(raw?.provider_card_id ?? '').trim() || undefined,
  };
}

/** The live cards in a card-list reply, newest first as the API sends them. */
export function cardsFrom(data: any): Card[] {
  const rows = Array.isArray(data?.cards) ? data.cards : [];
  return rows.filter((raw: any) => !isClosedCard(raw)).map(toCard);
}

/** The single cache for the card list; the Cards tab, Home and the new-card flow all share it. */
export const cardsQueryKey = (userId: string) => ['virtual-cards', userId];

export const cardsQueryOptions = (userId: string) => ({
  queryKey: cardsQueryKey(userId),
  queryFn: () => cardsApi.getVirtualCards(),
});

/** After a card is made, funded, frozen or changed: every list and balance that shows it. */
export function refreshCardData(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: ['virtual-cards'] });
  void queryClient.invalidateQueries({ queryKey: ['virtual-card'] });
  void queryClient.invalidateQueries({ queryKey: ['cards-tab-activity'] });
  void queryClient.invalidateQueries({ queryKey: ['wallet-summary'] });
  void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
}

/** The name printed on a new card: the profile's full name, in capitals, as long as a card allows. */
export function cardHolderName(user: Record<string, any> | null | undefined): string {
  const fromParts = [user?.firstname, user?.lastname]
    .map((part) => String(part ?? '').trim())
    .filter(Boolean)
    .join(' ');
  const fallback = String(user?.name ?? user?.full_name ?? user?.username ?? '').trim();
  const name = (fromParts || fallback || 'NYZEN USER').replace(/\s+/g, ' ').trim().toUpperCase();
  return name.length <= 26 ? name : name.slice(0, 26).trimEnd();
}
