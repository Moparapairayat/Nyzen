import { type DemoResult, type DemoRoutes, type RequestConfig, clone, ok } from '../core';
import { DEMO_FAQ, DEMO_TICKETS, ME } from '../fixtures/support';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.app.faq) return ok({ faq: clone(DEMO_FAQ) });
  if (path === UI_ROUTES.tickets.list) {
    const tickets = DEMO_TICKETS.map(({ replies, ...ticket }) => ticket);
    return ok({ tickets, pagination: { total: tickets.length } });
  }
  if (path.startsWith('/ticket/view/')) {
    const id = path.split('/').pop();
    const found = DEMO_TICKETS.find((ticket) => ticket.ticket === id);
    if (!found) return ok({ ticket: { ticket: id, subject: 'Support request', status: 'OPEN' }, replies: [] });
    const { replies, ...ticket } = found;
    return ok({ ticket, replies: clone(replies) });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.tickets.create) {
    const ticket = {
      ticket: String(482100 + DEMO_TICKETS.length),
      subject: String(payload.subject ?? 'Support request'),
      status: 'OPEN',
      priority: String(payload.priority ?? 'MEDIUM'),
      created_at_diff: 'Just now',
      last_reply: 'Just now',
      replies: [{ id: Date.now(), message: String(payload.message ?? ''), sender: ME, created_at_diff: 'Just now' }],
    };
    DEMO_TICKETS.unshift(ticket);
    return ok({ ticket: { id: ticket.ticket, ticket: ticket.ticket, subject: ticket.subject, status: ticket.status } });
  }
  if (path === UI_ROUTES.tickets.upload) {
    if (config?.onUploadProgress) config.onUploadProgress({ loaded: 1, total: 1 });
    return ok({ file: { name: `attachment-${Date.now()}.png`, url: 'nyzen-ui://uploads/attachment.png' } });
  }
  if (path.startsWith('/ticket/reply/')) {
    const found = DEMO_TICKETS.find((ticket) => ticket.ticket === path.split('/').pop());
    if (found) {
      found.replies.push({
        id: Date.now(),
        message: String(payload.message ?? ''),
        sender: ME,
        created_at_diff: 'Just now',
      });
      found.status = 'REPLIED';
      found.last_reply = 'Just now';
    }
    return ok({ ok: true });
  }
  if (path.startsWith('/ticket/close/')) {
    const found = DEMO_TICKETS.find((ticket) => ticket.ticket === path.split('/').pop());
    if (found) found.status = 'CLOSED';
    return ok({ ok: true });
  }
  return undefined;
}

export const supportRoutes: DemoRoutes = { get, post };
