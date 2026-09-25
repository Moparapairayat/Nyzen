import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { groupDigits, rateText, readTransferQuote } from '../src/features/cross-border/quote';
import { isInFlight, stageOf, stepsFor } from '../src/features/cross-border/tracking';

describe('reading a quote', () => {
  it('takes the server’s figures as they are', () => {
    const quote = readTransferQuote(
      {
        quote: {
          quote_id: 'q1',
          send_amount: 100,
          recipient_gets: 12160,
          source_fee: 1.5,
          total_debit: 101.5,
          rate: 121.6,
          limit_remaining: 900,
        },
      },
      'send',
      100,
    );
    assert.deepEqual(
      { id: quote?.id, send: quote?.send, receive: quote?.receive, fee: quote?.fee, total: quote?.total },
      { id: 'q1', send: 100, receive: 12160, fee: 1.5, total: 101.5 },
    );
    assert.equal(quote?.rate, 121.6);
    assert.equal(quote?.limitLeft, 900);
  });

  it('prefers our own fee over a bare `fee`, as the backend does', () => {
    const quote = readTransferQuote({ quote: { source_fee: 2, fee: 9, send_amount: 10 } }, 'send', 10);
    assert.equal(quote?.fee, 2);
  });

  it('fills in what the server leaves out from the side being typed', () => {
    const quote = readTransferQuote({ quote: { fee: 1, rate: 2 } }, 'receive', 50);
    assert.equal(quote?.receive, 50);
    assert.equal(quote?.total, (quote?.send ?? 0) + 1);
  });

  it('works out the rate when none is sent', () => {
    const quote = readTransferQuote({ quote: { send_amount: 10, recipient_gets: 25 } }, 'send', 10);
    assert.equal(quote?.rate, 2.5);
  });

  it('keeps the hold time only when it is a real date', () => {
    assert.equal(
      typeof readTransferQuote({ quote: { expires_at: '2026-09-25T12:00:00Z' } }, 'send', 1)?.expiresAt,
      'number',
    );
    assert.equal(readTransferQuote({ quote: { expires_at: 'soon' } }, 'send', 1)?.expiresAt, undefined);
  });

  it('has no limit unless the server sends one', () => {
    assert.equal(readTransferQuote({ quote: { send_amount: 1 } }, 'send', 1)?.limitLeft, undefined);
  });

  it('returns nothing without a quote', () => {
    assert.equal(readTransferQuote({}, 'send', 10), null);
    assert.equal(readTransferQuote(undefined, 'send', 10), null);
  });
});

describe('showing amounts and rates', () => {
  it('groups digits but keeps what was typed after the point', () => {
    assert.equal(groupDigits('1234567'), '1,234,567');
    assert.equal(groupDigits('1234.5'), '1,234.5');
    assert.equal(groupDigits('1234.'), '1,234.');
  });

  it('gives small rates four decimals and large ones two', () => {
    assert.equal(rateText(0.92), '0.9200');
    assert.equal(rateText(121.6), '121.60');
  });
});

describe('tracking', () => {
  it('reads the stage from whatever the provider calls it', () => {
    const cases: Array<[string, string]> = [
      ['PENDING', 'review'],
      ['under_review', 'review'],
      ['PROCESSING', 'sending'],
      ['in transit', 'sending'],
      ['COMPLETED', 'arrived'],
      ['settled', 'arrived'],
      ['FAILED', 'failed'],
      ['returned', 'failed'],
      ['CANCELLED', 'cancelled'],
    ];
    for (const [status, stage] of cases) assert.equal(stageOf(status), stage, status);
  });

  it('polls only while money is moving', () => {
    assert.equal(isInFlight('review'), true);
    assert.equal(isInFlight('sending'), true);
    assert.equal(isInFlight('arrived'), false);
    assert.equal(isInFlight('failed'), false);
  });

  const fallback: Array<[string, string]> = [
    ['Sent', ''],
    ['Checked', ''],
    ['With the bank', ''],
    ['Arrived', ''],
  ];

  it('works out the steps from the stage when the server sends none', () => {
    assert.deepEqual(
      stepsFor(undefined, 'sending', fallback).map((step) => step.state),
      ['done', 'done', 'active', 'todo'],
    );
    assert.deepEqual(
      stepsFor([], 'arrived', fallback).map((step) => step.state),
      ['done', 'done', 'done', 'done'],
    );
  });

  it('uses the server’s steps when it sends them', () => {
    const steps = stepsFor(
      [
        { label: 'Received', state: 'done', description: 'At the bank' },
        { label: 'Paying out', state: 'ACTIVE' },
        { state: 'weird' },
      ],
      'review',
      fallback,
    );
    assert.deepEqual(
      steps.map((step) => [step.label, step.state]),
      [
        ['Received', 'done'],
        ['Paying out', 'active'],
        ['Update', 'todo'],
      ],
    );
    assert.equal(steps[0].description, 'At the bank');
  });
});
