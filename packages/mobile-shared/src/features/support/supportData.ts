import { extractList } from '../../lib/api/helpers';

export type FaqEntry = { id: string; question: string; answer: string };

export type TicketStatus = 'open' | 'answered' | 'waiting' | 'closed';

export type TicketSummary = {
  id: string;
  number: string;
  subject: string;
  status: TicketStatus;
  updated: string;
};

/** FAQ rows come either flat or wrapped in the CMS's `data_values`. */
export function normalizeFaq(data: unknown): FaqEntry[] {
  return extractList<any>(data, 'faq')
    .map((row, index) => ({
      id: String(row?.id ?? index),
      question: String(row?.data_values?.question ?? row?.question ?? '').trim(),
      answer: String(row?.data_values?.answer ?? row?.answer ?? '').trim(),
    }))
    .filter((entry) => entry.question);
}

/** The server speaks in codes (0–3) or words; the app only needs four states. */
export function ticketStatus(raw: unknown): TicketStatus {
  const value = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (value === '3' || value.includes('close')) return 'closed';
  if (value === '1' || value.includes('answer') || value.includes('replied')) return 'answered';
  if (value === '2' || value.includes('reply') || value.includes('waiting') || value.includes('pending')) {
    return 'waiting';
  }
  return 'open';
}

export const TICKET_STATUS_LABEL: Record<TicketStatus, string> = {
  open: 'Open',
  answered: 'Answered',
  waiting: 'Awaiting reply',
  closed: 'Closed',
};

export function normalizeTickets(data: unknown): TicketSummary[] {
  return extractList<any>(data, 'tickets').map((row, index) => {
    const number = String(row?.ticket ?? row?.id ?? index);
    return {
      id: String(row?.ticket ?? row?.id ?? index),
      number,
      subject: String(row?.subject ?? '').trim() || 'Support request',
      status: ticketStatus(row?.status_text ?? row?.status),
      updated: String(row?.last_reply ?? row?.created_at_diff ?? row?.created_at ?? '').trim(),
    };
  });
}
