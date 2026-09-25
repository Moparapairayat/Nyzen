import type { Country } from '../../lib/api/types';
import { getCountryFlag } from '../../lib/data/countryDirectory';

/** Who money can go to: people found by name, ZenTag or number, and how a typed number is read. */

export type TabKey = 'recent' | 'contacts';
export type InputMode = 'mobile' | 'username';

export type Contact = {
  id: string;
  name: string;
  phone: string;
  username: string;
  usernameIdentifier: string | null;
  mobileIdentifier: string | null;
  countryCode: string | null;
  dialCode: string | null;
  avatarUrl: string | null;
  isFavorite: boolean;
  isVerified: boolean;
  source: 'recent' | 'favorite' | 'contact' | 'manual';
};

export type ResolveTarget = { kind: 'contact'; contact: Contact } | { kind: 'manual'; mode: InputMode; value: string };

export const digitsOnly = (value: string) => String(value ?? '').replace(/[^\d]/g, '');

export const sanitizePhone = (value: string): string => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return '';
  const digits = digitsOnly(trimmed);
  if (!digits) return '';
  return trimmed.startsWith('+') ? `+${digits}` : digits;
};

export const buildUsernameIdentifier = (value: string): string | null => {
  const trimmed = String(value ?? '').trim();
  if (!trimmed) return null;
  const withoutAt = trimmed.replace(/^@+/, '').trim();
  return withoutAt ? `@${withoutAt}` : null;
};

export const normalizeUsernameInput = (value: string): string => buildUsernameIdentifier(value) ?? '';

/** A search that is only digits (and phone punctuation) is a mobile number. */
export const looksLikePhone = (value: string) => /^\+?[\d\s\-()]+$/.test(value.trim()) && digitsOnly(value).length > 0;

export const getExpectedDigitsForCountry = (country: Country | null): number => {
  const fallback =
    String(country?.code ?? '')
      .trim()
      .toUpperCase() === 'BD'
      ? 11
      : 0;
  const raw = Number(country?.mobile_number_digit ?? fallback);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
};

const findCountryByCode = (countries: Country[], code?: string | null): Country | null => {
  const normalized = String(code ?? '')
    .trim()
    .toUpperCase();
  if (!normalized) return null;
  return (
    countries.find(
      (item) =>
        String(item.code ?? '')
          .trim()
          .toUpperCase() === normalized,
    ) ?? null
  );
};

const findCountryByDialCode = (countries: Country[], dialCode?: string | null): Country | null => {
  const normalized = String(dialCode ?? '').trim();
  if (!normalized) return null;
  return countries.find((item) => String(item.dial_code ?? '').trim() === normalized) ?? null;
};

export const findCountryForPhone = (
  countries: Country[],
  phone: string,
  countryCode?: string | null,
  dialCode?: string | null,
): Country | null => {
  const explicitCountry = findCountryByCode(countries, countryCode);
  if (explicitCountry) return explicitCountry;

  const explicitDial = findCountryByDialCode(countries, dialCode);
  if (explicitDial) return explicitDial;

  const normalizedPhone = sanitizePhone(phone);
  const phoneDigits = digitsOnly(normalizedPhone);
  if (!phoneDigits) return null;

  const sortedCountries = [...countries].sort(
    (left, right) => digitsOnly(String(right.dial_code ?? '')).length - digitsOnly(String(left.dial_code ?? '')).length,
  );

  for (const item of sortedCountries) {
    const dialDigits = digitsOnly(String(item.dial_code ?? ''));
    if (!dialDigits) continue;
    if (phoneDigits.startsWith(dialDigits) && normalizedPhone.startsWith('+')) return item;

    const expectedDigits = getExpectedDigitsForCountry(item);
    if (expectedDigits > 0 && phoneDigits.startsWith(dialDigits) && phoneDigits.length > expectedDigits) {
      return item;
    }
  }

  return null;
};

/** "01711112222" with "+880" -> "+88001711112222"; numbers that already carry a code are kept. */
export const withDialCode = (value: string, dialCode?: string | null): string => {
  const normalizedRaw = sanitizePhone(value);
  if (!normalizedRaw) return '';
  if (normalizedRaw.startsWith('+')) return normalizedRaw;

  const selectedDialCode = String(dialCode ?? '').trim();
  const dialDigits = digitsOnly(selectedDialCode);
  if (!dialDigits) return normalizedRaw;
  if (digitsOnly(normalizedRaw).startsWith(dialDigits)) return `+${digitsOnly(normalizedRaw)}`;

  return `${selectedDialCode}${digitsOnly(normalizedRaw)}`;
};

/** Same as withDialCode, but drops the local trunk zero: "01711…" -> "+8801711…". */
export const withDialCodeWithoutTrunkZero = (value: string, dialCode?: string | null): string => {
  const normalizedRaw = sanitizePhone(value);
  if (!normalizedRaw || normalizedRaw.startsWith('+')) return '';

  const selectedDialCode = String(dialCode ?? '').trim();
  if (!selectedDialCode) return '';

  const normalizedDigits = digitsOnly(normalizedRaw);
  const normalizedWithoutZero = normalizedDigits.replace(/^0+/, '');
  if (!normalizedWithoutZero || normalizedWithoutZero === normalizedDigits) return '';

  const dialDigits = digitsOnly(selectedDialCode);
  if (!dialDigits) return '';
  if (normalizedWithoutZero.startsWith(dialDigits)) return `+${normalizedWithoutZero}`;

  return `${selectedDialCode}${normalizedWithoutZero}`;
};

export const recipientKey = (contact: Contact) =>
  contact.usernameIdentifier ? `u:${contact.usernameIdentifier.toLowerCase()}` : `p:${digitsOnly(contact.phone)}`;

export const matchesQuery = (contact: Contact, rawQuery: string) => {
  const query = rawQuery.trim().toLowerCase().replace(/^@+/, '');
  if (!query) return true;
  if (contact.name.toLowerCase().includes(query)) return true;
  if (contact.username.toLowerCase().includes(query)) return true;
  const queryDigits = digitsOnly(query).replace(/^0+/, '');
  return queryDigits.length >= 3 && digitsOnly(contact.phone).includes(queryDigits);
};

export const flagOf = (code?: string | null) => {
  const flag = getCountryFlag(code ?? undefined);
  return flag === '--' ? '' : flag;
};

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;

export const recipientTabs: Array<{ key: TabKey; label: string }> = [
  { key: 'recent', label: 'Recent' },
  { key: 'contacts', label: 'Contacts' },
];

/** A recipient as the wallet API sends it, or null when it has no way to be reached. */
export function toContact(row: any, source: Contact['source']): Contact | null {
  const username = String(row?.username ?? '')
    .trim()
    .replace(/^@+/, '');
  const usernameIdentifier =
    buildUsernameIdentifier(String(row?.identifiers?.username ?? '').trim()) ?? buildUsernameIdentifier(username);
  const phone = sanitizePhone(String(row?.identifiers?.mobile ?? row?.mobile ?? '').trim());
  const name =
    String(row?.favorite_alias ?? '').trim() || String(row?.display_name ?? '').trim() || usernameIdentifier || phone;

  if (!usernameIdentifier && !phone) return null;

  const idFromApi = String(row?.id ?? '').trim();
  const fallbackId = usernameIdentifier ? `username:${usernameIdentifier.toLowerCase()}` : `mobile:${phone}`;

  return {
    id: idFromApi || fallbackId,
    name: name || 'Recipient',
    phone,
    username,
    usernameIdentifier,
    mobileIdentifier: phone || null,
    countryCode:
      String(row?.country_code ?? '')
        .trim()
        .toUpperCase() || null,
    dialCode: String(row?.dial_code ?? '').trim() || null,
    avatarUrl: String(row?.avatar_url ?? row?.avatar ?? row?.image_url ?? '').trim() || null,
    isFavorite: Boolean(row?.is_favorite) || source === 'favorite',
    isVerified: Boolean(row?.is_verified),
    source,
  };
}

/** A phone contact, placed in its country when the number tells us which. */
export function contactFromPhone(local: { name?: string | null; phone: string }, countries: Country[]): Contact | null {
  const phone = sanitizePhone(local.phone);
  if (!phone) return null;
  const key = `p:${digitsOnly(phone)}`;
  const matchedCountry = findCountryForPhone(countries, phone);
  return {
    id: `local:${key}`,
    name: String(local.name ?? '').trim() || phone,
    phone,
    username: '',
    usernameIdentifier: null,
    mobileIdentifier: phone || null,
    countryCode:
      String(matchedCountry?.code ?? '')
        .trim()
        .toUpperCase() || null,
    dialCode: String(matchedCountry?.dial_code ?? '').trim() || null,
    avatarUrl: null,
    isFavorite: false,
    isVerified: false,
    source: 'contact',
  };
}

export const usernameOf = (contact: Contact): string =>
  contact.usernameIdentifier ?? buildUsernameIdentifier(contact.username) ?? '';

export const mobileOf = (contact: Contact): string => contact.mobileIdentifier ?? sanitizePhone(contact.phone);

/**
 * Every way of writing this recipient the wallet might know them by, most likely first:
 * a ZenTag with and without the @, a number with the country code, without the trunk zero, as typed.
 * A typed local number of the wrong length is an error, not a lookup.
 */
export function lookupCandidates(
  target: ResolveTarget,
  country: Country | null,
  countries: Country[],
): { candidates: string[] } | { error: string } {
  let candidates: string[];
  if (target.kind === 'manual') {
    const expected = getExpectedDigitsForCountry(country);
    if (
      target.mode === 'mobile' &&
      !target.value.startsWith('+') &&
      expected > 0 &&
      digitsOnly(target.value).length !== expected
    ) {
      return {
        error: `Use exactly ${expected} digits for ${country?.name ?? 'this country'}, or start with the country code (+).`,
      };
    }
    const username = normalizeUsernameInput(target.value);
    candidates =
      target.mode === 'username'
        ? [username, username.replace(/^@/, '')]
        : [
            withDialCode(target.value, country?.dial_code),
            withDialCodeWithoutTrunkZero(target.value, country?.dial_code),
            sanitizePhone(target.value),
          ];
  } else {
    const item = target.contact;
    const contactCountry = findCountryForPhone(countries, mobileOf(item), item.countryCode, item.dialCode) ?? country;
    candidates = [
      usernameOf(item),
      item.username,
      mobileOf(item),
      withDialCode(item.phone, contactCountry?.dial_code),
      withDialCodeWithoutTrunkZero(item.phone, contactCountry?.dial_code),
    ];
  }
  const unique = [...new Set(candidates.map((item) => String(item ?? '').trim()).filter(Boolean))];
  return unique.length ? { candidates: unique } : { error: 'Recipient is required.' };
}
