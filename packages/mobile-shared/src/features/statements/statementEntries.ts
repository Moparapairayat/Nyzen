import { extractApiErrorMessage } from '../../lib/api/helpers';
import type { StatementEntry } from '../../lib/api/types';
import type { TransactionRowData } from '../transactions/components/TransactionRow';

/** What a statement can be narrowed to, and how each choice reads. */
export type Direction = 'all' | 'credit' | 'debit';
export type Category = 'all' | 'wallet' | 'payments' | 'banking' | 'growth';
export type Status = 'all' | 'pending' | 'completed' | 'failed';

export const CATEGORIES: Array<{ key: Category; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'wallet', label: 'Wallet' },
  { key: 'payments', label: 'Payments' },
  { key: 'banking', label: 'Banking' },
  { key: 'growth', label: 'Savings & growth' },
];

export const STATUSES: Array<{ key: Status; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'completed', label: 'Completed' },
  { key: 'pending', label: 'Pending' },
  { key: 'failed', label: 'Failed' },
];

export const DIRECTIONS: Array<{ key: Direction; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'credit', label: 'Money in' },
  { key: 'debit', label: 'Money out' },
];

/** The detail screens a statement line may name; anything else opens the generic one. */
const DETAIL_SCREENS = new Set(['TransactionDetailsScreen', 'BankTransferTransactionDetailsScreen', 'MfsTrackScreen']);

/** "2026-09-25", in local time. */
export const toIsoDate = (value: Date) =>
  `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;

export const parseDate = (value?: string) => {
  const parsed = new Date(String(value ?? '').trim());
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

/** "25 Sept 2026". */
export const shortDate = (value?: string) => {
  const parsed = parseDate(value);
  return parsed ? parsed.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
};

/** Keeps server paths and stack traces out of what the customer reads. */
export const cleanError = (error: unknown, fallback: string) => {
  const message = extractApiErrorMessage(error, fallback).trim();
  return /\.php|App\\|Illuminate\\|vendor\\|^[A-Z]:\\|stack trace|argument #|must be of type/i.test(message)
    ? fallback
    : message;
};

export const entryKey = (entry: StatementEntry) =>
  `${entry.id ?? ''}:${entry.reference ?? ''}:${entry.created_at ?? ''}`;

/** A statement line drawn the same way as a transaction in the history. */
export const toRow = (entry: StatementEntry): TransactionRowData => {
  const counterparty = entry.counterparty && typeof entry.counterparty === 'object' ? entry.counterparty : null;
  return {
    id: entryKey(entry),
    title: String(entry.title ?? 'Transaction'),
    subtitle: String(entry.subtitle ?? entry.reference ?? 'Wallet activity'),
    note: String(entry.note ?? '').trim() || undefined,
    createdAt: entry.created_at,
    amount: Math.abs(Number(entry.amount ?? entry.net_amount ?? 0)) || 0,
    currency: String(entry.currency ?? 'USD').toUpperCase(),
    direction: String(entry.direction).toLowerCase() === 'debit' ? 'debit' : 'credit',
    status: entry.status_text ?? entry.status,
    icon: String(entry.icon ?? '') || 'wallet-outline',
    logoUrl: String(entry.meta?.logo_url ?? '').trim() || undefined,
    counterparty: counterparty
      ? {
          type: String(counterparty.type ?? '').toUpperCase() || undefined,
          name: String(counterparty.name ?? counterparty.username ?? '').trim() || undefined,
          avatarUrl: String(counterparty.avatar_url ?? '').trim() || undefined,
        }
      : undefined,
  };
};

/** Where tapping a statement line goes, and what that screen needs to show it. */
export function detailRouteFor(entry: StatementEntry): { screen: string; params: Record<string, unknown> } {
  const named = String(entry.detail_screen ?? 'TransactionDetailsScreen').trim();
  const screen = DETAIL_SCREENS.has(named) ? named : 'TransactionDetailsScreen';
  const reference = String(entry.detail_reference ?? entry.reference ?? '').trim();
  if (screen !== 'TransactionDetailsScreen') {
    return { screen, params: { reference: reference || undefined, id: reference || undefined } };
  }
  return {
    screen,
    params: {
      txReference: reference || undefined,
      preferRemoteDetails: Boolean(reference),
      transaction: {
        trx: reference || undefined,
        reference: reference || undefined,
        amount: entry.amount ?? entry.net_amount,
        final_amount: entry.net_amount,
        charge: entry.fee,
        currency: entry.currency,
        status: entry.status,
        status_text: entry.status_text,
        created_at: entry.created_at,
        details: entry.subtitle,
        note: entry.note,
        remark: entry.type,
        trx_type: String(entry.direction).toLowerCase() === 'debit' ? '-' : '+',
      },
    },
  };
}

/** Consecutive lines under one day heading ("Today", "Mon, 22 Sep"). */
export function groupByDay<T>(items: T[], dayOf: (item: T) => string) {
  const out: Array<{ title: string; items: T[] }> = [];
  for (const item of items) {
    const title = dayOf(item);
    const last = out[out.length - 1];
    if (last && last.title === title) last.items.push(item);
    else out.push({ title, items: [item] });
  }
  return out;
}

/** Who the PDF is for, from whatever the profile has. */
export function statementHolder(user: any) {
  return {
    name:
      String(user?.name ?? '').trim() ||
      [user?.firstname, user?.lastname].filter(Boolean).join(' ').trim() ||
      'NyZen customer',
    zenTag: user?.username ? `@${String(user.username).replace(/^@+/, '')}` : undefined,
    mobile: String(user?.mobile ?? user?.phone ?? '').trim() || undefined,
    email: String(user?.email ?? '').trim() || undefined,
    address:
      [user?.address, user?.city, user?.state, user?.zip, user?.country_name ?? user?.country]
        .map((part: unknown) => (typeof part === 'string' ? part.trim() : ''))
        .filter(Boolean)
        .join(', ') || undefined,
  };
}
