import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  CORRIDORS,
  OTHER_CORRIDOR,
  arrivalDate,
  corridorFor,
  countryOf,
  groupIban,
  isValidAba,
  isValidIban,
  isValidSwift,
} from '../src/features/bank-transfer/corridors';
import { accountNumberOf, maskAccount } from '../src/features/bank-transfer/bankTransferCatalog';

describe('IBAN', () => {
  it('accepts real IBANs from several countries, with or without spaces', () => {
    for (const iban of [
      'GB29 NWBK 6016 1331 9268 19',
      'DE89370400440532013000',
      'FR1420041010050500013M02606',
      'AE070331234567890123456',
      'de89 3704 0044 0532 0130 00',
    ]) {
      assert.equal(isValidIban(iban), true, iban);
    }
  });

  it('rejects a typo in any digit', () => {
    assert.equal(isValidIban('DE89370400440532013001'), false);
    assert.equal(isValidIban('GB29NWBK60161331926818'), false);
  });

  it('rejects things that are not IBANs', () => {
    for (const value of ['', 'DE89', '1234567890123456', 'D189370400440532013000']) {
      assert.equal(isValidIban(value), false, value);
    }
  });

  it('groups in fours for reading back', () => {
    assert.equal(groupIban('GB29NWBK60161331926819'), 'GB29 NWBK 6016 1331 9268 19');
  });
});

describe('ABA routing number', () => {
  it('passes the checksum for real routing numbers', () => {
    assert.equal(isValidAba('021000021'), true);
    assert.equal(isValidAba('011000015'), true);
  });

  it('fails a changed digit or the wrong length', () => {
    assert.equal(isValidAba('021000022'), false);
    assert.equal(isValidAba('02100002'), false);
    assert.equal(isValidAba('02100002a'), false);
  });
});

describe('SWIFT / BIC', () => {
  it('takes 8 or 11 characters', () => {
    assert.equal(isValidSwift('DEUTDEFF'), true);
    assert.equal(isValidSwift('DEUTDEFF500'), true);
  });

  it('rejects other lengths and lower case', () => {
    assert.equal(isValidSwift('DEUTDEF'), false);
    assert.equal(isValidSwift('DEUTDEFF5'), false);
    assert.equal(isValidSwift('deutdeff'), false);
  });
});

describe('corridors', () => {
  it('lists each country once', () => {
    const countries = CORRIDORS.map((corridor) => corridor.country);
    assert.equal(new Set(countries).size, countries.length);
  });

  it('gives every corridor at least one rail and one currency', () => {
    for (const corridor of CORRIDORS) {
      assert.ok(corridor.rails.length > 0, `${corridor.country} has no rail`);
      assert.ok(corridor.currencies.length > 0, `${corridor.country} has no currency`);
    }
  });

  it('sends to Bangladesh only, and files anything else under another country', () => {
    assert.equal(countryOf('BD', '1234567890123'), 'BD');
    assert.equal(countryOf(undefined, 'DE89370400440532013000'), OTHER_CORRIDOR.country);
    assert.equal(countryOf(undefined, '12345678'), OTHER_CORRIDOR.country);
  });

  it('knows "another country" but not made-up codes', () => {
    assert.equal(corridorFor(OTHER_CORRIDOR.country), OTHER_CORRIDOR);
    assert.equal(corridorFor('ZZ'), null);
  });
});

describe('arrival date', () => {
  it('skips the weekend', () => {
    const friday = new Date(2026, 8, 25);
    assert.equal(arrivalDate(1, friday).getDay(), 1);
    assert.equal(arrivalDate(2, friday).getDate(), 29);
  });

  it('is the same day for instant rails', () => {
    const friday = new Date(2026, 8, 25);
    assert.equal(arrivalDate(0, friday).getDate(), 25);
  });
});

describe('account numbers', () => {
  it('prefers the IBAN, then the account number', () => {
    assert.equal(accountNumberOf({ iban: 'DE89', account_number: '123' }), 'DE89');
    assert.equal(accountNumberOf({ account_number: '123' }), '123');
  });

  it('masks all but the last four', () => {
    assert.equal(maskAccount('0532013000'), '•••• 3000');
  });
});
