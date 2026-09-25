import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  type HistoryTransaction,
  dayGroupsOf,
  dedupeRows,
  mapHistoryTransaction,
  monthRange,
  shiftMonth,
  totalsOf,
} from '../src/features/transactions/history';
import {
  parseTxDate,
  statusLabel,
  statusTone,
  transactionHeadline,
  txClock,
} from '../src/features/transactions/txFormat';

describe('transaction status', () => {
  it('sorts every provider word into three tones', () => {
    const cases: Array<[string | undefined, string]> = [
      ['COMPLETED', 'success'],
      ['success', 'success'],
      [undefined, 'success'],
      ['PROCESSING', 'warning'],
      ['under review', 'warning'],
      ['on_hold', 'warning'],
      ['FAILED', 'danger'],
      ['declined', 'danger'],
      ['REVERSED', 'danger'],
      ['cancelled', 'danger'],
    ];
    for (const [status, tone] of cases) assert.equal(statusTone(status), tone, String(status));
  });

  it('labels cancelled apart from failed', () => {
    assert.equal(statusLabel('cancelled'), 'Canceled');
    assert.equal(statusLabel('failed'), 'Failed');
    assert.equal(statusLabel('pending'), 'Pending');
  });
});

describe('transaction dates', () => {
  it('reads the server’s "YYYY-MM-DD HH:MM:SS" as well as ISO', () => {
    assert.equal(parseTxDate('2026-09-25 14:05:00')?.getHours(), 14);
    assert.equal(parseTxDate('not a date'), null);
    assert.equal(parseTxDate(undefined), null);
  });

  it('shows a 12-hour clock', () => {
    assert.equal(txClock(new Date(2026, 8, 25, 0, 7)), '12:07 AM');
    assert.equal(txClock(new Date(2026, 8, 25, 14, 30)), '2:30 PM');
  });
});

describe('headline', () => {
  it('puts the person first for transfers between people', () => {
    const headline = transactionHeadline({
      id: '1',
      title: 'Send money',
      subtitle: 'Wallet transfer',
      amount: 5,
      currency: 'USD',
      direction: 'debit',
      icon: 'send',
      counterparty: { type: 'USER', name: 'Sophia Khan' },
    });
    assert.deepEqual(headline, { title: 'Sophia Khan', subtitle: 'Sent money' });
  });
});

describe('history rows', () => {
  it('reads a wallet API row: direction, absolute amount, upper-case currency', () => {
    const tx = mapHistoryTransaction(
      { reference: 'T1', direction: 'DEBIT', amount: -12.5, currency: 'eur', created_at: '2026-09-25 10:00:00' },
      0,
    );
    assert.equal(tx.reference, 'T1');
    assert.equal(tx.direction, 'debit');
    assert.equal(tx.amount, 12.5);
    assert.equal(tx.signedAmount, -12.5);
    assert.equal(tx.currency, 'EUR');
  });

  it('never leaves a row without a reference', () => {
    assert.equal(mapHistoryTransaction({}, 3).reference, 'tx-3');
  });

  it('keeps the first of two rows with the same reference', () => {
    const rows = [
      mapHistoryTransaction({ reference: 'A', amount: 1 }, 0),
      mapHistoryTransaction({ reference: 'A', amount: 2 }, 1),
      mapHistoryTransaction({ reference: 'B', amount: 3 }, 2),
    ];
    assert.deepEqual(
      dedupeRows(rows).map((row) => row.amount),
      [1, 3],
    );
  });
});

describe('months', () => {
  it('covers the whole month, leap years included', () => {
    assert.deepEqual(monthRange({ year: 2028, month: 1 }), { from: '2028-02-01', to: '2028-02-29' });
    assert.deepEqual(monthRange({ year: 2026, month: 8 }), { from: '2026-09-01', to: '2026-09-30' });
  });

  it('steps across the year boundary', () => {
    assert.deepEqual(shiftMonth({ year: 2026, month: 0 }, -1), { year: 2025, month: 11 });
    assert.deepEqual(shiftMonth({ year: 2026, month: 11 }, 1), { year: 2027, month: 0 });
  });
});

describe('totals and days', () => {
  const tx = (reference: string, direction: string, amount: number, status = 'completed', currency = 'USD') =>
    mapHistoryTransaction(
      { reference, direction, amount, status, currency, created_at: '2026-09-25 10:00:00' },
      0,
    ) as HistoryTransaction;

  it('counts money in and out, but not what failed', () => {
    assert.deepEqual(totalsOf([tx('a', 'credit', 100), tx('b', 'debit', 30), tx('c', 'debit', 50, 'failed')]), {
      total_in: 100,
      total_out: 30,
    });
  });

  it('gives a day its net when it stayed in one currency', () => {
    const [day] = dayGroupsOf([tx('a', 'credit', 100), tx('b', 'debit', 30)]);
    assert.equal(day.items.length, 2);
    assert.match(day.total ?? '', /^\+\$70\.00$/);
  });

  it('gives no net for a mixed-currency day or a single transaction', () => {
    assert.equal(dayGroupsOf([tx('a', 'credit', 100), tx('b', 'debit', 30, 'completed', 'EUR')])[0].total, undefined);
    assert.equal(dayGroupsOf([tx('a', 'credit', 100)])[0].total, undefined);
  });
});
