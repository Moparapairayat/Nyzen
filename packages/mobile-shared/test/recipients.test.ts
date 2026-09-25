import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Country } from '../src/lib/api/types';
import {
  contactFromPhone,
  findCountryForPhone,
  lookupCandidates,
  looksLikePhone,
  matchesQuery,
  normalizeUsernameInput,
  toContact,
  withDialCode,
  withDialCodeWithoutTrunkZero,
} from '../src/features/send-money/recipients';

const BD = { id: 1, code: 'BD', name: 'Bangladesh', dial_code: '+880', mobile_number_digit: 11 } as unknown as Country;
const GB = {
  id: 2,
  code: 'GB',
  name: 'United Kingdom',
  dial_code: '+44',
  mobile_number_digit: 10,
} as unknown as Country;
const COUNTRIES = [BD, GB];

describe('reading what was typed', () => {
  it('tells numbers from ZenTags', () => {
    assert.equal(looksLikePhone('01711 223344'), true);
    assert.equal(looksLikePhone('+44 (20) 7946-0958'), true);
    assert.equal(looksLikePhone('@sophia'), false);
    assert.equal(looksLikePhone('sophia'), false);
  });

  it('writes ZenTags with one @', () => {
    assert.equal(normalizeUsernameInput('sophia'), '@sophia');
    assert.equal(normalizeUsernameInput('@@sophia '), '@sophia');
    assert.equal(normalizeUsernameInput('  '), '');
  });
});

describe('dial codes', () => {
  it('adds the country code to a local number', () => {
    assert.equal(withDialCode('01711223344', '+880'), '+88001711223344');
    assert.equal(withDialCodeWithoutTrunkZero('01711223344', '+880'), '+8801711223344');
  });

  it('keeps a number that already has one', () => {
    assert.equal(withDialCode('+8801711223344', '+44'), '+8801711223344');
    assert.equal(withDialCode('8801711223344', '+880'), '+8801711223344');
    assert.equal(withDialCodeWithoutTrunkZero('+8801711223344', '+880'), '');
  });

  it('finds the country of an international number', () => {
    assert.equal(findCountryForPhone(COUNTRIES, '+447946095800')?.code, 'GB');
    assert.equal(findCountryForPhone(COUNTRIES, '+8801711223344')?.code, 'BD');
    assert.equal(findCountryForPhone(COUNTRIES, '01711223344'), null);
    assert.equal(findCountryForPhone(COUNTRIES, '01711223344', 'gb')?.code, 'GB');
  });
});

describe('recipients from the wallet', () => {
  it('prefers the saved alias, then the display name', () => {
    const contact = toContact(
      { id: 7, favorite_alias: 'Mum', display_name: 'Rahima Khan', username: 'rahima', mobile: '+8801711223344' },
      'favorite',
    );
    assert.equal(contact?.name, 'Mum');
    assert.equal(contact?.usernameIdentifier, '@rahima');
    assert.equal(contact?.isFavorite, true);
  });

  it('drops anyone with neither a ZenTag nor a number', () => {
    assert.equal(toContact({ display_name: 'Ghost' }, 'recent'), null);
  });

  it('places a phone contact in its country', () => {
    const contact = contactFromPhone({ name: 'Tom', phone: '+44 7946 095800' }, COUNTRIES);
    assert.equal(contact?.countryCode, 'GB');
    assert.equal(contact?.source, 'contact');
    assert.equal(contactFromPhone({ name: 'Empty', phone: 'n/a' }, COUNTRIES), null);
  });

  it('matches by name, ZenTag or at least three digits of the number', () => {
    const contact = toContact({ display_name: 'Sophia Khan', username: 'sophia', mobile: '+8801711223344' }, 'recent')!;
    assert.equal(matchesQuery(contact, 'soph'), true);
    assert.equal(matchesQuery(contact, '@sophia'), true);
    assert.equal(matchesQuery(contact, '223344'), true);
    assert.equal(matchesQuery(contact, '17'), false);
    assert.equal(matchesQuery(contact, 'alex'), false);
  });
});

describe('looking someone up', () => {
  it('tries a ZenTag with and without the @', () => {
    assert.deepEqual(lookupCandidates({ kind: 'manual', mode: 'username', value: 'sophia' }, BD, COUNTRIES), {
      candidates: ['@sophia', 'sophia'],
    });
  });

  it('tries a local number with the code, without the trunk zero, and as typed', () => {
    assert.deepEqual(lookupCandidates({ kind: 'manual', mode: 'mobile', value: '01711223344' }, BD, COUNTRIES), {
      candidates: ['+88001711223344', '+8801711223344', '01711223344'],
    });
  });

  it('refuses a local number of the wrong length', () => {
    const result = lookupCandidates({ kind: 'manual', mode: 'mobile', value: '0171122' }, BD, COUNTRIES);
    assert.ok('error' in result && /11 digits for Bangladesh/.test(result.error));
  });

  it('lets an international number through whatever its length', () => {
    const result = lookupCandidates({ kind: 'manual', mode: 'mobile', value: '+447946095800' }, BD, COUNTRIES);
    assert.ok('candidates' in result && result.candidates.includes('+447946095800'));
  });

  it('asks the wallet about a saved contact by ZenTag first', () => {
    const contact = toContact({ username: 'sophia', mobile: '+8801711223344' }, 'recent')!;
    const result = lookupCandidates({ kind: 'contact', contact }, BD, COUNTRIES);
    assert.ok('candidates' in result);
    assert.equal(result.candidates[0], '@sophia');
    assert.ok(result.candidates.includes('+8801711223344'));
  });
});
