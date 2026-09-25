import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { handleDemoRequest } from '../src/demo/demoBackend';
import { UI_ROUTES } from '../src/lib/api/routes';

/** Every string route in UI_ROUTES, with the ones that take an id filled in. */
function allPaths(node: unknown, out: string[] = []): string[] {
  for (const value of Object.values(node as Record<string, unknown>)) {
    if (typeof value === 'string') out.push(value);
    else if (typeof value === 'function') out.push((value as (id: string) => string)('demo-1'));
    else if (value && typeof value === 'object') allPaths(value, out);
  }
  return out;
}

describe('demo backend', () => {
  // An unknown id or an empty form may be refused, but always with a message the app can show.
  for (const method of ['GET', 'POST'] as const) {
    it(`answers every ${method} the app can make`, () => {
      for (const path of allPaths(UI_ROUTES)) {
        try {
          const response = handleDemoRequest(method, path, {}, {});
          assert.equal(response.status, 'success', `${method} ${path}`);
        } catch (error: any) {
          const message = error?.response?.data?.message ?? error?.message;
          assert.ok(message && String(message).length > 3, `${method} ${path} failed without a message`);
        }
      }
    });
  }

  it('serves the sample help content', () => {
    const faq = handleDemoRequest('GET', UI_ROUTES.app.faq, {}, {});
    assert.ok(faq.data.faq.length >= 5);
    const tickets = handleDemoRequest('GET', UI_ROUTES.tickets.list, {}, {});
    assert.ok(tickets.data.tickets.length >= 2);
  });

  it('opens a ticket, then shows it first with the message as its first reply', () => {
    handleDemoRequest('POST', UI_ROUTES.tickets.create, {}, { subject: 'Card declined', message: 'At the shop' });
    const [first] = handleDemoRequest('GET', UI_ROUTES.tickets.list, {}, {}).data.tickets;
    assert.equal(first.subject, 'Card declined');
    const view = handleDemoRequest('GET', UI_ROUTES.tickets.view(first.ticket), {}, {});
    assert.equal(view.data.replies[0].message, 'At the shop');
  });
});
