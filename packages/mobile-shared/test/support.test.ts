import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFaq, normalizeTickets, ticketStatus } from '../src/features/support/supportData';

describe('ticket status', () => {
  it('understands both the numeric codes and the words', () => {
    const cases: Array<[unknown, string]> = [
      [0, 'open'],
      ['0', 'open'],
      [1, 'answered'],
      ['Answered', 'answered'],
      [2, 'waiting'],
      ['Customer reply', 'waiting'],
      [3, 'closed'],
      ['CLOSED', 'closed'],
      [undefined, 'open'],
    ];
    for (const [raw, status] of cases) assert.equal(ticketStatus(raw), status, String(raw));
  });
});

describe('FAQ', () => {
  it('reads flat rows and CMS rows, and drops rows without a question', () => {
    const faq = normalizeFaq({
      faq: [
        { id: 1, question: 'Flat?', answer: 'Yes' },
        { id: 2, data_values: { question: 'From the CMS?', answer: 'Also yes' } },
        { id: 3, answer: 'No question here' },
      ],
    });
    assert.deepEqual(
      faq.map((entry) => entry.question),
      ['Flat?', 'From the CMS?'],
    );
    assert.equal(faq[1].answer, 'Also yes');
  });
});

describe('ticket list', () => {
  it('fills in a subject and uses the ticket number as the id', () => {
    const [ticket] = normalizeTickets({ tickets: [{ ticket: '482013', status: 1, last_reply: '5 min ago' }] });
    assert.equal(ticket.id, '482013');
    assert.equal(ticket.subject, 'Support request');
    assert.equal(ticket.status, 'answered');
    assert.equal(ticket.updated, '5 min ago');
  });
});
