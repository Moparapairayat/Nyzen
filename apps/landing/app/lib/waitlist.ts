import type { CardDesign } from '../components/NyzenCard';

export const API = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'https://api.nyzen.space/api/v1';
const vercelDomain = process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;
export const SITE =
  process.env.NEXT_PUBLIC_SITE_URL || (vercelDomain ? `https://${vercelDomain}` : 'https://nyzen.one');

export const STORE_KEY = 'nyzen.waitlist';
export const REF_KEY = 'nyzen.ref';
export const DESIGN_KEY = 'nyzen.waitlist.design';

export type Spot = {
  first_name: string | null;
  position: number;
  joined_as: number;
  founding: boolean;
  total: number;
  referral_code: string;
  referrals: number;
  places_per_referral: number;
  already_joined?: boolean;
};

export type Stats = {
  total: number;
  today: number;
  founding_spots: number;
  founding_left: number;
  recent: string[];
};

/** Card finishes someone can pick for their founding card; Pulse is earned with referrals. */
export const DEFAULT_DESIGN: CardDesign = 'jade';
export const WAITLIST_DESIGNS: CardDesign[] = ['jade', 'aurora', 'marble', 'signature', 'pulse'];
export const PULSE_UNLOCK = 5;

/** What bringing friends earns, in order. */
export const TIERS = [
  { friends: 1, title: 'Jump the line', body: 'Every friend moves you up 10 places.' },
  { friends: 3, title: 'Early access', body: 'Get in with the very first wave.' },
  { friends: PULSE_UNLOCK, title: 'Pulse card', body: 'Unlock the members-only Pulse design.' },
  { friends: 10, title: 'Day one', body: 'Your account opens on launch day.' },
];

/** Referral codes are letters and digits only; anything else is dropped. */
export const cleanCode = (value: string | null | undefined) =>
  (value ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 16);

export const isDesign = (value: string | null | undefined): value is CardDesign =>
  !!value && (WAITLIST_DESIGNS as string[]).includes(value);

export const readStore = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const writeStore = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private windows can refuse storage; everything still works for this visit.
  }
};

const spots = new Map<string, Promise<Spot | null>>();

/** Look up a spot by its code; the waitlist form and the invite banner share one request. */
export function fetchSpot(code: string): Promise<Spot | null> {
  const key = cleanCode(code);
  if (!key) return Promise.resolve(null);
  if (!spots.has(key)) {
    spots.set(
      key,
      fetch(`${API}/waitlist/${key}`, { headers: { Accept: 'application/json' } })
        .then((res) => (res.ok ? (res.json() as Promise<Spot>) : null))
        .catch(() => null),
    );
  }
  return spots.get(key)!;
}

/** The line as it stands: counts, today's joins and founding spots, all from the backend. */
export function fetchStats(): Promise<Stats | null> {
  return fetch(`${API}/waitlist/stats`, { headers: { Accept: 'application/json' } })
    .then((res) => (res.ok ? (res.json() as Promise<Stats>) : null))
    .catch(() => null);
}

export type JoinBody = { name?: string; email: string; ref?: string; source?: string };

/** Join the line. Resolves with the HTTP status and the spot (null when it failed). */
export async function joinWaitlist(body: JoinBody): Promise<{ status: number; data: Spot | null }> {
  const res = await fetch(`${API}/waitlist`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => null)) as Spot | null;
  return { status: res.status, data: res.ok ? data : null };
}

export const shareUrl = (code: string, design: CardDesign) =>
  `${SITE}/?ref=${code}${design === DEFAULT_DESIGN ? '' : `&c=${design}`}`;

export const fmt = (n: number) => n.toLocaleString('en-US');
