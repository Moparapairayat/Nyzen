import { useEffect, useState } from 'react';
import { authService } from '../../lib/api/auth';
import { extractApiErrorMessage } from '../../lib/api/helpers';
import type { Country } from '../../lib/api/types';
import { buildCountryList, getDeviceCountryCode, getPreferredCountry } from '../../lib/data/countryDirectory';
import { getRegionCountryCode, getSimCountryCode } from '../../lib/device/deviceCountry';

/** Everything the sign-up steps collect, kept in memory until the account is open. */
export type SignupState = {
  country: Country | null;
  /** True once the person chose a country themselves, so we stop guessing. */
  countryPicked: boolean;
  email: string;
  requestId: string;
  resendInSeconds: number;
  expiresInSeconds: number;
  devCode: string;
  /** Proof the email was verified; the server wants it on every later call. */
  token: string;
  password: string;
  mobile: string;
  /** Proof the mobile number got a WhatsApp code; tied to that exact number. */
  mobileToken: string;
  /** The number the proof is for, so a changed number needs a new code. */
  mobileVerifiedFor: string;
  pin: string;
  firstName: string;
  lastName: string;
  /** YYYY-MM-DD */
  dateOfBirth: string;
  address: string;
  city: string;
  region: string;
  zip: string;
  username: string;
  /** Signed up through Google or Apple: the email is verified and no password is needed. */
  social: 'google' | 'apple' | null;
};

const blank = (): SignupState => ({
  country: null,
  countryPicked: false,
  email: '',
  requestId: '',
  resendInSeconds: 0,
  expiresInSeconds: 0,
  devCode: '',
  token: '',
  password: '',
  mobile: '',
  mobileToken: '',
  mobileVerifiedFor: '',
  pin: '',
  firstName: '',
  lastName: '',
  dateOfBirth: '',
  address: '',
  city: '',
  region: '',
  zip: '',
  username: '',
  social: null,
});

let state = blank();

export const signup = {
  get: (): SignupState => state,
  patch(next: Partial<SignupState>) {
    state = { ...state, ...next };
  },
  reset() {
    state = blank();
  },
};

type SavedDraft = {
  first_name?: string | null;
  last_name?: string | null;
  username?: string | null;
  country?: string | null;
  mobile_number?: string | null;
  date_of_birth?: string | null;
  address?: string | null;
  city?: string | null;
  state?: string | null;
  zip?: string | null;
} | null;

/** Fills blanks from a draft the server kept, without overwriting what was typed here. */
export function prefillFromDraft(draft: SavedDraft, countries: Country[]) {
  if (!draft) return;
  const current = signup.get();
  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '');
  const savedCountry = findCountry(countries, text(draft.country));
  signup.patch({
    firstName: current.firstName || text(draft.first_name),
    lastName: current.lastName || text(draft.last_name),
    username: current.username || text(draft.username).replace(/^@+/, '').toLowerCase(),
    mobile: current.mobile || text(draft.mobile_number).replace(/\D/g, ''),
    dateOfBirth:
      current.dateOfBirth || (/^\d{4}-\d{2}-\d{2}$/.test(text(draft.date_of_birth)) ? text(draft.date_of_birth) : ''),
    address: current.address || text(draft.address),
    city: current.city || text(draft.city),
    region: current.region || text(draft.state),
    zip: current.zip || text(draft.zip),
    country: current.countryPicked ? current.country : (savedCountry ?? current.country),
  });
}

/** Matches a country by ISO code ("BD") or dial code ("+880"). */
export function findCountry(countries: Country[], value?: string | null): Country | null {
  const wanted = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!wanted) return null;
  return (
    countries.find(
      (item) =>
        String(item.code ?? '')
          .trim()
          .toUpperCase() === wanted,
    ) ??
    countries.find((item) => String(item.dial_code ?? '').trim() === wanted) ??
    null
  );
}

/** Saves progress on the server so the person can finish later. Never blocks a step. */
export function saveDraft(fields: {
  first_name?: string;
  last_name?: string;
  username?: string;
  country?: string;
  mobile_number?: string;
  date_of_birth?: string;
  address?: string;
  city?: string;
  state?: string;
  zip?: string;
}) {
  const token = signup.get().token;
  if (!token) return;
  authService.updateRegisterDraft({ registration_otp_token: token, ...fields }).catch(() => undefined);
}

export function signupError(error: unknown, fallback = 'Something went wrong. Please try again.') {
  const maybe = error as any;
  if (maybe?.code === 'ECONNABORTED' || /timeout/i.test(String(maybe?.message ?? ''))) {
    return 'That took too long. Check your connection and try again.';
  }
  if (maybe?.message === 'Network Error') {
    return "We couldn't reach NyZen. Check your connection and try again.";
  }
  return extractApiErrorMessage(error, fallback);
}

/* Steps and progress */

export const SIGNUP_SECTIONS = ['Account', 'Security', 'You', 'Verify'] as const;

export type SignupStepKey =
  | 'country'
  | 'email'
  | 'otp'
  | 'password'
  | 'phone'
  | 'pin'
  | 'name'
  | 'birthday'
  | 'address'
  | 'username'
  | 'review'
  | 'done';

// [section, position in section, steps in section]
const PLACE: Record<SignupStepKey, [number, number, number]> = {
  country: [0, 1, 4],
  email: [0, 2, 4],
  otp: [0, 3, 4],
  password: [0, 4, 4],
  phone: [1, 1, 2],
  pin: [1, 2, 2],
  name: [2, 1, 5],
  birthday: [2, 2, 5],
  address: [2, 3, 5],
  username: [2, 4, 5],
  review: [2, 5, 5],
  done: [3, 0, 1],
};

export function stepSection(step: SignupStepKey) {
  return PLACE[step][0];
}

/** How full each section's bar is on this step. */
export function stepFills(step: SignupStepKey): number[] {
  const [section, position, count] = PLACE[step];
  return SIGNUP_SECTIONS.map((_, index) => (index < section ? 1 : index === section ? position / count : 0));
}

// The bar on the step that was last on screen, so the next one grows from it.
let shownFills: number[] = [0, 0, 0, 0];
export const progressMemory = {
  get: () => shownFills,
  set: (fills: number[]) => {
    shownFills = fills;
  },
};

/* Countries, loaded once for every step that needs them */

let countryCache: { list: Country[]; preferred: Country | null } | null = null;

export function useSignupCountries() {
  const [data, setData] = useState(countryCache);

  useEffect(() => {
    if (countryCache) return undefined;
    let active = true;
    (async () => {
      let list = buildCountryList();
      let networkCode: string | undefined;
      const simLookup = getSimCountryCode();
      try {
        const response = await authService.getCountries();
        // The server's list is the one the team curates, so it stands even when it is empty: a
        // country they stopped offering must not quietly come back from the built-in copy.
        list = buildCountryList(Array.isArray(response?.countries) ? response.countries : [], {
          includeSeed: false,
        });
        networkCode = response?.detected_country_code;
      } catch {
        // The server did not answer, so the built-in list stands in until it does.
      }
      // Best guess first, all without asking for a permission: the SIM card (right even on a VPN),
      // then where the connection comes from, then the phone's Region and language settings.
      const guesses = [await simLookup, networkCode, getRegionCountryCode(), getDeviceCountryCode()];
      const preferred =
        guesses
          .filter((code): code is string => Boolean(code))
          .map((code) => list.find((country) => String(country.code ?? '').toUpperCase() === code))
          .find(Boolean) ??
        getPreferredCountry(list, { fallbackCountryCode: 'BD' }) ??
        list[0] ??
        null;
      countryCache = { list, preferred };
      if (active) setData(countryCache);
    })();
    return () => {
      active = false;
    };
  }, []);

  return { countries: data?.list ?? [], preferred: data?.preferred ?? null, loading: !data };
}
