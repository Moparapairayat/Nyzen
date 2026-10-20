import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { currencyDecimals, formatMoney } from '../src/lib/money/money';
import { formatCurrencyAmount, formatMoney as formatAnyCurrency } from '../src/lib/money/currencyStore';
import { applyAmountKey, type AmountKey } from '../src/lib/money/amountInput';

describe('formatMoney', () => {
  it('groups thousands and keeps two decimals', () => {
    assert.equal(formatMoney(12000, 'USD'), '$12,000.00');
    assert.equal(formatMoney(0.5, 'EUR'), '€0.50');
  });

  it('uses the right number of decimals per currency', () => {
    assert.equal(currencyDecimals('JPY'), 0);
    assert.equal(currencyDecimals('bhd'), 3);
    assert.equal(currencyDecimals('BDT'), 2);
    assert.equal(formatMoney(1500, 'JPY'), '¥1,500');
  });

  it('shows any ISO currency, not just the four wallet ones', () => {
    assert.match(formatMoney(250, 'AED'), /AED\s?250\.00/);
    assert.match(formatMoney(99.9, 'INR'), /₹99\.90/);
  });

  it('signs amounts only when asked', () => {
    assert.equal(formatMoney(-5, 'USD'), '$5.00');
    assert.equal(formatMoney(-5, 'USD', { signed: true }), '−$5.00');
    assert.equal(formatMoney(5, 'USD', { signed: true }), '+$5.00');
    assert.equal(formatMoney(0, 'USD', { signed: true }), '$0.00');
  });

  it('never prints NaN', () => {
    assert.equal(formatMoney(Number.NaN, 'USD'), '$0.00');
  });
});

describe('amount keypad', () => {
  const type = (keys: AmountKey[], max?: number) => keys.reduce((text, key) => applyAmountKey(text, key, max), '');

  it('builds an amount key by key', () => {
    assert.equal(type(['1', '2', '.', '5']), '12.5');
  });

  it('stops at two decimals', () => {
    assert.equal(type(['1', '.', '2', '3', '4']), '1.23');
  });

  it('starts a decimal with a zero and allows only one point', () => {
    assert.equal(type(['.', '5']), '0.5');
    assert.equal(type(['1', '.', '.', '5']), '1.5');
  });

  it('replaces a lone zero instead of writing 05', () => {
    assert.equal(type(['0', '5']), '5');
  });

  it('caps the whole part', () => {
    assert.equal(type(['9', '9', '9', '9'], 3), '999');
    assert.equal(type(['9', '9', '9', '.', '5'], 3), '999.5');
  });

  it('deletes one character at a time', () => {
    assert.equal(type(['1', '2', 'back']), '1');
    assert.equal(type(['back']), '');
  });
});

describe('wallet amounts in any currency', () => {
  it('shows the two balances, and taka paid out, with their signs', () => {
    assert.equal(formatCurrencyAmount(12000, 'USD'), '$12,000.00');
    assert.equal(formatCurrencyAmount(-3.5, 'USDT'), '-₮3.50');
    assert.equal(formatAnyCurrency(25, 'USDT'), '₮25.00');
    // Taka is no balance, only paid out (wallets, banks, bills), and keeps its sign.
    assert.equal(formatCurrencyAmount(5, 'bdt'), '৳5.00');
    assert.equal(formatAnyCurrency(1500, 'BDT'), '৳1,500.00');
  });

  it('shows another currency as itself, never as dollars', () => {
    assert.equal(formatCurrencyAmount(4120, 'INR'), '₹4,120.00');
    // A no-break space keeps the code and the amount on one line.
    assert.equal(formatCurrencyAmount(500, 'AED'), 'AED 500.00');
    assert.equal(formatCurrencyAmount(1500, 'JPY'), '¥1,500');
    assert.equal(formatCurrencyAmount(10, 'NGN'), 'NGN 10.00');
  });

  it('agrees with formatMoney for every code', () => {
    for (const code of ['USD', 'EUR', 'GBP', 'BDT', 'INR', 'AED', 'JPY', 'KWD']) {
      assert.equal(formatCurrencyAmount(1234.5, code), formatAnyCurrency(1234.5, code), code);
    }
  });
});
