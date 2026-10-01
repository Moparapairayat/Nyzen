import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  currencyChips,
  greetingFor,
  hiddenBalance,
  kycStatusOf,
  quickContactsFrom,
  sendParamsFor,
} from '../src/features/home/homeData';
import { countryFlag } from '../src/lib/data/countryDirectory';

describe('home', () => {
  it('greets by the time of day', () => {
    assert.equal(greetingFor(8), 'Good morning');
    assert.equal(greetingFor(12), 'Good afternoon');
    assert.equal(greetingFor(21), 'Good evening');
  });

  it('hides a balance with about as many dots as it has digits', () => {
    assert.equal(hiddenBalance('$12,000.00'), '•••••••');
    assert.equal(hiddenBalance('$5.00'), '•••••');
    assert.equal(hiddenBalance('$1,234,567,890.00'), '••••••••••');
  });

  it('reads the verification code', () => {
    assert.deepEqual([1, 2, 3, 0, '1', null].map(kycStatusOf), [
      'approved',
      'pending',
      'rejected',
      'required',
      'approved',
      'required',
    ]);
  });

  it('keeps the currency chips in one order, whatever the wallet sends', () => {
    assert.deepEqual(currencyChips({ wallets: [{ currency: 'bdt' }, { currency: 'JPY' }] }, 'USDT'), [
      'USD',
      'USDT',
      'GBP',
      'BDT',
    ]);
  });

  it('shows up to eight people who can be paid, by ZenTag or number', () => {
    const contacts = quickContactsFrom([
      { display_name: 'Sophia Khan', username: '@sophia', country_code: 'gb' },
      { mobile: '+8801711223344' },
      { display_name: 'Nobody' },
      ...Array.from({ length: 10 }, (_, index) => ({ username: `user${index}` })),
    ]);
    assert.equal(contacts.length, 8);
    assert.equal(contacts[0].username, 'sophia');
    assert.equal(contacts[0].countryCode, 'GB');
    assert.equal(contacts[1].name, '+8801711223344');
    assert.ok(!contacts.some((contact) => contact.name === 'Nobody'));
    assert.equal(quickContactsFrom(undefined).length, 0);
  });

  it('pays a quick contact by ZenTag when they have one', () => {
    assert.equal(
      sendParamsFor({ key: 'a', name: 'Sophia', username: 'sophia', mobile: '+1' }).recipientIdentifier,
      '@sophia',
    );
    assert.equal(sendParamsFor({ key: 'b', name: 'Noah', mobile: '+8801711' }).recipientIdentifier, '+8801711');
  });

  it('draws country flags, and nothing for a code that isn’t one', () => {
    assert.equal(countryFlag('bd'), '🇧🇩');
    assert.equal(countryFlag('X'), '');
    assert.equal(countryFlag(null), '');
  });
});
