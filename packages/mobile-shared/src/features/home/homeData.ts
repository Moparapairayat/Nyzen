import type { CardFaceName } from '../../ui/CardFace';
import type { CurrencyCode } from '../../lib/money/currencyStore';
import { SUPPORTED_CURRENCIES } from '../accounts/accountKit';
import type { Card } from '../cards/cardData';
import { faceForTheme } from '../cards/components/cardTheme';

/** What the home screen shows, worked out from the dashboard, wallet and card responses. */

export type HomeCard = {
  id: string;
  cardId: string;
  face: CardFaceName;
  last4: string;
  balance: number;
  currency: string;
  brand: 'visa' | 'mastercard';
  kind: 'Virtual' | 'Physical';
  frozen: boolean;
};

export function toHomeCard(card: Card): HomeCard {
  return {
    id: card.id,
    cardId: card.cardId,
    face: faceForTheme(card.theme),
    last4: card.last4,
    balance: card.balance,
    currency: card.currency,
    brand: card.brand,
    kind: card.formFactor,
    frozen: card.frozen,
  };
}

/** Someone paid recently, for the Quick Transfer row. */
export type QuickContact = {
  key: string;
  name: string;
  username?: string;
  mobile?: string;
  avatarUrl?: string;
  countryCode?: string;
};

/** Up to eight people paid recently, each reachable by ZenTag or number. */
export function quickContactsFrom(rows: unknown): QuickContact[] {
  const list = Array.isArray(rows) ? rows : [];
  return list
    .map((row: any, index: number) => {
      const username = String(row?.username ?? '')
        .trim()
        .replace(/^@+/, '');
      const mobile = String(row?.mobile ?? '').trim();
      const name = String(row?.display_name ?? row?.name ?? '').trim() || (username ? `@${username}` : mobile);
      return {
        key: username || mobile || `contact-${index}`,
        name,
        username: username || undefined,
        mobile: mobile || undefined,
        avatarUrl: String(row?.avatar_url ?? '').trim() || undefined,
        countryCode:
          String(row?.country_code ?? '')
            .trim()
            .toUpperCase() || undefined,
      };
    })
    .filter((contact) => contact.name !== '' && (contact.username || contact.mobile))
    .slice(0, 8);
}

/** What the amount screen needs to pay a quick contact straight away. */
export function sendParamsFor(contact: QuickContact) {
  const identifier = contact.username ? `@${contact.username}` : (contact.mobile ?? '');
  return {
    recipient: {
      name: contact.name,
      phone: contact.mobile ?? identifier,
      identifier,
      username: contact.username,
      avatar_url: contact.avatarUrl,
    },
    recipientIdentifier: identifier,
  };
}

/** The currency chips: the wallet's own currencies and the supported ones, always in the same order. */
export function currencyChips(summary: any, active: CurrencyCode): CurrencyCode[] {
  const fromApi = [
    ...(Array.isArray(summary?.wallets) ? summary.wallets : []),
    ...(Array.isArray(summary?.supported_currencies) ? summary.supported_currencies : []),
  ]
    .map((item: any) =>
      String(item?.currency ?? item?.code ?? item ?? '')
        .trim()
        .toUpperCase(),
    )
    .filter((code: string): code is CurrencyCode => SUPPORTED_CURRENCIES.includes(code as CurrencyCode));
  const list = new Set<CurrencyCode>([active, ...fromApi, ...SUPPORTED_CURRENCIES]);
  return SUPPORTED_CURRENCIES.filter((code) => list.has(code));
}

export type KycStatus = 'required' | 'started' | 'pending' | 'rejected' | 'approved';

/** The profile's `kv` code: 1 verified, 2 in review, 3 turned down, anything else not started. */
export function kycStatusOf(value: unknown): KycStatus {
  const code = Number(value);
  // 4: opened the check but left before sending it, so nothing is being reviewed yet.
  return code === 1 ? 'approved' : code === 2 ? 'pending' : code === 3 ? 'rejected' : code === 4 ? 'started' : 'required';
}

export function greetingFor(hour: number) {
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

/** A small mark for the time of day, beside the greeting. */
export function greetingEmojiFor(hour: number) {
  return hour < 12 ? '☀️' : hour < 18 ? '🌤️' : '🌙';
}

/** Dots about as wide as the balance they hide, so the eye beside it barely moves. */
export function hiddenBalance(shown: string) {
  return '•'.repeat(Math.min(10, Math.max(5, shown.replace(/\D/g, '').length)));
}
