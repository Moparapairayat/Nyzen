/*
 * Where bank transfers can go, and what each country's banks need to receive one. The server can
 * send its own list and requirements; until it does, this is the list the app uses.
 */

export type FieldKind = 'text' | 'digits' | 'upper';

/** One detail a country's banks need, e.g. a sort code or an IBAN. */
export type CorridorField = {
  key: string;
  label: string;
  placeholder: string;
  kind: FieldKind;
  maxLength: number;
  hint?: string;
  optional?: boolean;
  /** How to show it while typing, e.g. "20-00-00". */
  format?: (clean: string) => string;
  /** Null when fine, or what's wrong. */
  validate?: (clean: string) => string | null;
  /** Marks the field that identifies the bank, for looking the bank up. */
  identifiesBank?: boolean;
};

/** A way money reaches the country: its own fast network, or SWIFT. */
export type Rail = {
  code: string;
  label: string;
  /** Working days until it arrives; 0 means within hours. */
  days: number;
  speed: string;
  note: string;
  /** SWIFT needs the bank's SWIFT code and the recipient's address. */
  swift?: boolean;
};

export type Corridor = {
  country: string;
  name: string;
  flag: string;
  currencies: string[];
  region?: string;
  fields: CorridorField[];
  rails: Rail[];
  /** The country's rules ask why the money is being sent. */
  needsPurpose?: boolean;
  /** Banks here can confirm the account holder's name before paying. */
  nameCheck?: boolean;
  popular?: boolean;
};

const onlyDigits = (value: string) => value.replace(/\D/g, '');
const clean = (value: string, kind: FieldKind) =>
  kind === 'digits' ? onlyDigits(value) : kind === 'upper' ? value.toUpperCase().replace(/[^A-Z0-9]/g, '') : value;

/** Tidies what was typed into what the field stores. */
export const cleanField = (field: CorridorField, value: string) => clean(value, field.kind);

/** IBAN check: move the first four characters to the end, turn letters to numbers, mod 97 must be 1. */
export function isValidIban(value: string) {
  const iban = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const moved = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const char of moved) {
    const code = char >= 'A' && char <= 'Z' ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of code) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

/** US ABA routing number checksum: 3·(d1+d4+d7) + 7·(d2+d5+d8) + (d3+d6+d9) divisible by 10. */
export function isValidAba(value: string) {
  if (!/^\d{9}$/.test(value)) return false;
  const d = value.split('').map(Number);
  return (3 * (d[0] + d[3] + d[6]) + 7 * (d[1] + d[4] + d[7]) + (d[2] + d[5] + d[8])) % 10 === 0;
}

export const isValidSwift = (value: string) => /^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(value);

/** "GB29NWBK60161331926819" as "GB29 NWBK 6016 1331 9268 19". */
export const groupIban = (value: string) => value.replace(/(.{4})/g, '$1 ').trim();

const accountField = (min: number, max: number, label = 'Account number'): CorridorField => ({
  key: 'account_number',
  label,
  placeholder: min === max ? `${min} digits` : `${min}–${max} digits`,
  kind: 'digits',
  maxLength: max,
  validate: (v) =>
    v.length < min || v.length > max ? (min === max ? `Enter ${min} digits.` : `Enter ${min} to ${max} digits.`) : null,
});

const SWIFT_RAIL: Rail = {
  code: 'swift',
  label: 'SWIFT',
  days: 3,
  speed: '2–4 working days',
  note: 'Works with every bank. Banks along the way may take a fee.',
  swift: true,
};

export const CORRIDORS: Corridor[] = [
  {
    country: 'BD',
    name: 'Bangladesh',
    flag: '🇧🇩',
    currencies: ['BDT'],
    region: 'Asia',
    popular: true,
    needsPurpose: true,
    fields: [
      { key: 'bank_name', label: 'Bank', placeholder: 'e.g. BRAC Bank', kind: 'text', maxLength: 80 },
      { key: 'branch_name', label: 'Branch', placeholder: 'e.g. Gulshan', kind: 'text', maxLength: 80 },
      {
        key: 'routing_number',
        label: 'Routing number',
        placeholder: '9 digits',
        kind: 'digits',
        maxLength: 9,
        identifiesBank: true,
        hint: 'On a cheque, or from the bank’s website.',
        validate: (v) => (v.length !== 9 ? 'A routing number has 9 digits.' : null),
      },
      accountField(10, 17),
    ],
    rails: [
      {
        code: 'npsb',
        label: 'NPSB',
        days: 0,
        speed: 'Usually within minutes',
        note: 'Bangladesh’s instant network, most banks.',
      },
      { code: 'beftn', label: 'BEFTN', days: 1, speed: 'Same or next working day', note: 'Works with every bank.' },
    ],
  },
];

/**
 * Transfers go to banks in Bangladesh only. This stands in for any other country only to show
 * transfers made before, never to start one.
 */
export const OTHER_CORRIDOR: Corridor = {
  country: 'XX',
  name: 'Another country',
  flag: '🌐',
  currencies: ['USD'],
  fields: [
    {
      key: 'swift_code',
      label: 'SWIFT / BIC',
      placeholder: '8 or 11 characters',
      kind: 'upper',
      maxLength: 11,
      identifiesBank: true,
      validate: (v) => (!isValidSwift(v) ? 'A SWIFT code is 8 or 11 letters and numbers.' : null),
    },
    {
      key: 'account_number',
      label: 'Account number or IBAN',
      placeholder: 'As the bank gives it',
      kind: 'upper',
      maxLength: 34,
      validate: (v) => (v.length < 5 ? 'Enter the full account number.' : null),
    },
  ],
  rails: [SWIFT_RAIL],
  needsPurpose: true,
};

/** Fields every SWIFT transfer needs on top of the country's own. */
export const SWIFT_FIELDS: CorridorField[] = [
  {
    key: 'swift_code',
    label: 'SWIFT / BIC',
    placeholder: '8 or 11 characters',
    kind: 'upper',
    maxLength: 11,
    validate: (v) => (!isValidSwift(v) ? 'A SWIFT code is 8 or 11 letters and numbers.' : null),
  },
];

export const ADDRESS_FIELDS: CorridorField[] = [
  { key: 'address', label: 'Street address', placeholder: 'House, street', kind: 'text', maxLength: 120 },
  { key: 'city', label: 'City', placeholder: 'City', kind: 'text', maxLength: 60 },
  { key: 'postcode', label: 'Postcode', placeholder: 'Optional', kind: 'text', maxLength: 16, optional: true },
];

export const PURPOSES = [
  'Family support',
  'Salary',
  'Education',
  'Medical',
  'Business payment',
  'Property or rent',
  'Savings or investment',
  'Gift',
  'Travel',
];

export const corridorFor = (country: string) =>
  CORRIDORS.find((item) => item.country === country) ?? (country === OTHER_CORRIDOR.country ? OTHER_CORRIDOR : null);

/** A saved account's country, from its country code or its IBAN. */
export function countryOf(countryCode?: string, accountNumber?: string) {
  if (countryCode && corridorFor(countryCode)) return countryCode;
  const prefix = String(accountNumber ?? '')
    .slice(0, 2)
    .toUpperCase();
  return corridorFor(prefix) ? prefix : OTHER_CORRIDOR.country;
}

/** Adds working days (Mon–Fri) to today. Public holidays aren't known here, so it's an estimate. */
export function arrivalDate(days: number, from = new Date()) {
  const date = new Date(from);
  let left = days;
  while (left > 0) {
    date.setDate(date.getDate() + 1);
    const day = date.getDay();
    if (day !== 0 && day !== 6) left -= 1;
  }
  return date;
}

/** "today", "tomorrow" or "Mon, 29 Sep". */
export function arrivalLabel(days: number) {
  const date = arrivalDate(days);
  const today = new Date();
  const diff = Math.round(
    (new Date(date.toDateString()).getTime() - new Date(today.toDateString()).getTime()) / 86_400_000,
  );
  if (diff <= 0) return 'today';
  if (diff === 1) return 'tomorrow';
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}
