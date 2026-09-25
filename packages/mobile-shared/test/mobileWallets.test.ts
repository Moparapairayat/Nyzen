import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  WALLET_CORRIDORS,
  corridorOfWallet,
  fullNumber,
  isUpiId,
  maskNumber,
  nationalNumber,
  walletCorridorFor,
  walletForNumber,
} from '../src/features/mfs/mfsCorridors';

describe('phone numbers', () => {
  it('reduces any way of writing a number to the national number', () => {
    for (const typed of ['01712345678', '+8801712345678', '008801712345678', '880 1712-345678', '1712345678']) {
      assert.equal(nationalNumber(typed, '880'), '1712345678', typed);
    }
  });

  it('does not strip a short number that merely starts like the dial code', () => {
    assert.equal(nationalNumber('880123', '880'), '880123');
  });

  it('writes and masks numbers for display', () => {
    assert.equal(fullNumber('1712345678', '880'), '+880 1712345678');
    assert.equal(maskNumber('1712345678', '880'), '+880 17•• •••678');
    assert.equal(maskNumber('12345', '880'), '+880 12345');
  });
});

describe('UPI IDs', () => {
  it('takes name@bank', () => {
    assert.equal(isUpiId('priya.sharma@okaxis'), true);
    assert.equal(isUpiId(' ravi_99@ybl '), true);
  });

  it('rejects phone numbers and half-written IDs', () => {
    for (const value of ['9876543210', 'priya@', '@okaxis', 'priya@1bank']) {
      assert.equal(isUpiId(value), false, value);
    }
  });
});

describe('wallet corridors', () => {
  it('gives every wallet a unique id', () => {
    const ids = WALLET_CORRIDORS.flatMap((corridor) => corridor.wallets.map((wallet) => wallet.id));
    assert.equal(new Set(ids).size, ids.length);
  });

  it('finds the corridor a wallet belongs to', () => {
    for (const corridor of WALLET_CORRIDORS) {
      for (const wallet of corridor.wallets) {
        assert.equal(corridorOfWallet(wallet.id)?.country, corridor.country);
      }
    }
    assert.equal(corridorOfWallet('nope'), null);
  });

  it('has sensible fees: cash-out and incentive are percentages', () => {
    for (const corridor of WALLET_CORRIDORS) {
      if (corridor.incentivePercent !== undefined)
        assert.ok(corridor.incentivePercent > 0 && corridor.incentivePercent < 10);
      for (const wallet of corridor.wallets) {
        if (wallet.cashOutPercent !== undefined) {
          assert.ok(wallet.cashOutPercent >= 0 && wallet.cashOutPercent < 10, `${wallet.id} cash-out`);
        }
      }
    }
  });

  it('picks the wallet from the number where networks decide it', () => {
    const withPrefixes = WALLET_CORRIDORS.find((corridor) =>
      corridor.wallets.some((wallet) => wallet.prefixes?.length),
    );
    if (!withPrefixes) return;
    const wallet = withPrefixes.wallets.find((item) => item.prefixes?.length)!;
    const number = `${wallet.prefixes![0]}1234567`;
    assert.equal(walletForNumber(withPrefixes, number)?.id, wallet.id);
  });

  it('knows Bangladesh, with its government incentive', () => {
    const bd = walletCorridorFor('BD');
    assert.ok(bd);
    assert.equal(bd.currency, 'BDT');
    assert.equal(bd.incentivePercent, 2.5);
  });
});
