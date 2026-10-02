import type { AppIconName } from '../../ui/AppIcon';
import { mapThemeFromApi } from './components/cardTheme';

/** What a card's settings screen reads and offers: caps, the limit upgrade, and the lost-card steps. */

export const NAME_LIMIT = 22;
export const DAILY_CAPS: Array<number | null> = [null, 50, 100, 250, 500];
export const MONTHLY_CAPS: Array<number | null> = [null, 500, 1000, 2500, 5000];

const text = (value: unknown) => String(value ?? '').trim();

/** A positive number, or null for "no cap". */
export const numberOrNull = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
};

export type CardSettings = {
  name: string;
  theme: ReturnType<typeof mapThemeFromApi>;
  daily: number | null;
  monthly: number | null;
  spendAlerts: boolean;
  declineAlerts: boolean;
  /** Freeze the card once spending passes a cap: the one real stop, as the card partner can't. */
  freezeOnCap: boolean;
};

/**
 * The card's settings as the server has them, with anything just changed on this screen on top,
 * so a choice shows at once rather than after the server confirms it.
 */
export function readCardSettings(
  raw: any,
  card: { name?: string; theme?: string } | null,
  local: Record<string, any>,
): CardSettings {
  const saved = (raw?.settings ?? raw?.meta?.settings ?? {}) as Record<string, any>;
  return {
    name: String(local.card_name ?? card?.name ?? ''),
    theme: mapThemeFromApi(String(local.theme ?? card?.theme ?? '')),
    daily: 'daily_limit' in local ? local.daily_limit : numberOrNull(saved.daily_limit),
    monthly: 'monthly_limit' in local ? local.monthly_limit : numberOrNull(saved.monthly_limit),
    spendAlerts: local.spend_alerts ?? saved.spend_alerts !== false,
    declineAlerts: local.decline_alerts ?? saved.decline_alerts !== false,
    freezeOnCap: local.freeze_on_cap ?? saved.freeze_on_cap === true,
  };
}

/** Where the limit upgrade stands: already upgraded, just asked for, or what the server says. */
export function upgradeStatusOf(raw: any, justSent: boolean): string {
  if (/upgrad|premium|tier_?2|high/.test(String(raw?.limit_tier ?? '').toLowerCase())) return 'approved';
  if (justSent) return 'pending';
  return String(raw?.upgrade_status ?? 'none').toLowerCase();
}

export type ProfileCheck = { key: string; label: string; value: string; ok: boolean; fix: 'profile' | 'kyc' };

/** What the card provider needs to raise the limit, and whether the profile has each one. */
export function upgradeProfileChecks(user: Record<string, any>): ProfileCheck[] {
  return [
    {
      key: 'name',
      label: 'Full name',
      value: [text(user.firstname), text(user.lastname)].filter(Boolean).join(' ') || text(user.name),
      ok: Boolean(text(user.firstname) && text(user.lastname)) || text(user.name).includes(' '),
      fix: 'profile',
    },
    {
      key: 'dob',
      label: 'Date of birth',
      value: Number(user.kv) === 1 ? 'From your verified ID' : '',
      ok: Number(user.kv) === 1,
      fix: 'kyc',
    },
    {
      key: 'address',
      label: 'Home address',
      value: [text(user.address), text(user.city), text(user.zip)].filter(Boolean).join(', '),
      ok: Boolean(text(user.address) && text(user.city) && text(user.zip)),
      fix: 'profile',
    },
    {
      key: 'country',
      label: 'Country',
      value: text(user.country_name ?? user.country_code ?? user.country),
      ok: Boolean(text(user.country_code ?? user.country)),
      fix: 'profile',
    },
    {
      key: 'phone',
      label: 'Mobile number',
      value: text(user.mobile ?? user.phone),
      ok: Boolean(text(user.mobile ?? user.phone)),
      fix: 'profile',
    },
    { key: 'email', label: 'Email', value: text(user.email), ok: Boolean(text(user.email)), fix: 'profile' },
  ];
}

/** "Spend up to $5,000\nHold up to $10,000" for one tier, from whichever limits the provider sends. */
export function tierLine(limits: Record<string, any> | undefined, money: (value: number) => string) {
  const tier = limits ?? {};
  const spend = Number(tier.spend ?? tier.monthly_spend ?? tier.transaction ?? 0);
  const hold = Number(tier.balance ?? tier.max_balance ?? 0);
  return [spend > 0 ? `Spend up to ${money(spend)}` : '', hold > 0 ? `Hold up to ${money(hold)}` : '']
    .filter(Boolean)
    .join('\n');
}

/** "$100 a day · $1,000 a month". */
export function capsLine(daily: number | null, monthly: number | null, money: (value: number) => string) {
  if (!daily && !monthly) return 'No caps set';
  return [daily ? `${money(daily)} a day` : '', monthly ? `${money(monthly)} a month` : ''].filter(Boolean).join(' · ');
}

export type LostStepKey = 'freeze' | 'move' | 'cancel' | 'new';
export type LostStep = { key: LostStepKey; title: string; body: string; done: boolean; icon: AppIconName };

/** What to do when a card is lost, in order; the first one not done is the next to do. */
export function lostCardSteps(
  card: { frozen: boolean; balance: number },
  canceled: boolean,
  money: (value: number) => string,
): LostStep[] {
  const hasBalance = card.balance > 0.004;
  return [
    {
      key: 'freeze',
      title: 'Freeze the card',
      body: 'Stops every new payment straight away.',
      done: card.frozen || canceled,
      icon: 'snow',
    },
    {
      key: 'move',
      title: hasBalance ? `Move ${money(card.balance)} to your wallet` : 'Card balance is empty',
      body: 'Keeps your money safe before the card is closed.',
      done: !hasBalance,
      icon: 'incoming',
    },
    {
      key: 'cancel',
      title: 'Cancel the card',
      body: 'The card number stops working for good.',
      done: canceled,
      icon: 'closeCircle',
    },
    {
      key: 'new',
      title: 'Get a new card',
      body: 'A fresh number for your online shopping.',
      done: false,
      icon: 'card',
    },
  ];
}
