import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanError,
  detailRouteFor,
  groupByDay,
  statementHolder,
  toIsoDate,
  toRow,
} from '../src/features/statements/statementEntries';

describe('statement lines', () => {
  it('writes dates as local YYYY-MM-DD', () => {
    assert.equal(toIsoDate(new Date(2026, 0, 5)), '2026-01-05');
  });

  it('draws a line like a transaction: absolute amount, direction, upper-case currency', () => {
    const row = toRow({ id: 1, title: 'Coffee', amount: -4.5, currency: 'usd', direction: 'DEBIT' } as any);
    assert.equal(row.amount, 4.5);
    assert.equal(row.direction, 'debit');
    assert.equal(row.currency, 'USD');
  });

  it('opens bank and wallet transfers on their own tracking screens', () => {
    assert.deepEqual(detailRouteFor({ detail_screen: 'MfsTrackScreen', reference: 'M1' } as any), {
      screen: 'MfsTrackScreen',
      params: { reference: 'M1', id: 'M1' },
    });
  });

  it('opens anything unknown on the generic details screen', () => {
    const route = detailRouteFor({ detail_screen: 'SomethingNew', reference: 'T1', direction: 'debit' } as any);
    assert.equal(route.screen, 'TransactionDetailsScreen');
    assert.equal((route.params.transaction as any).trx_type, '-');
  });

  it('groups consecutive lines under their day', () => {
    const groups = groupByDay(['a1', 'a2', 'b1', 'a3'], (item) => item[0]);
    assert.deepEqual(
      groups.map((group) => [group.title, group.items.length]),
      [
        ['a', 2],
        ['b', 1],
        ['a', 1],
      ],
    );
  });
});

describe('statement PDF holder', () => {
  it('builds a name, ZenTag and address from whatever the profile has', () => {
    const holder = statementHolder({
      firstname: 'Mopara',
      lastname: 'Ayat',
      username: '@@mopara',
      city: 'Dhaka',
      country_name: 'Bangladesh',
    });
    assert.equal(holder.name, 'Mopara Ayat');
    assert.equal(holder.zenTag, '@mopara');
    assert.equal(holder.address, 'Dhaka, Bangladesh');
    assert.equal(statementHolder(undefined).name, 'NyZen customer');
  });
});

describe('error messages', () => {
  it('never shows the customer a server path or stack trace', () => {
    const leak = { response: { data: { message: 'Call to undefined method in /var/www/app/Services/X.php' } } };
    assert.equal(cleanError(leak, 'Could not load this statement.'), 'Could not load this statement.');
  });

  it('keeps a plain message', () => {
    assert.equal(cleanError(new Error('Choose a shorter period.'), 'Fallback'), 'Choose a shorter period.');
  });
});
