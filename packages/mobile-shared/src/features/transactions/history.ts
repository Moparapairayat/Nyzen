import type { TransactionItem } from '../../lib/api/types';
import { formatCurrencyAmount } from '../../lib/money/currencyStore';
import { parseTxDate, statusTone, txDayLabel } from './txFormat';

/** The transaction history: what the wallet API sends, and the filters and groups the list uses. */

export type HistoryFilterOption = {
  value: string;
  label: string;
  count?: number;
};

export type WalletHistoryResponse = {
  transactions?: Record<string, any>[];
  summary?: Record<string, any>;
  filters?: {
    categories?: HistoryFilterOption[];
    directions?: HistoryFilterOption[];
    statuses?: HistoryFilterOption[];
    order?: HistoryFilterOption[];
  };
  pagination?: {
    current_page?: number;
    last_page?: number;
    total?: number;
    per_page?: number;
  };
};

export type HistoryTransaction = {
  id: string;
  reference: string;
  title: string;
  subtitle: string;
  note?: string;
  createdAt?: string;
  amount: number;
  signedAmount: number;
  currency: string;
  direction: 'credit' | 'debit';
  icon: string;
  /** Merchant, biller or operator logo when the provider supplies one. */
  logoUrl?: string;
  counterparty?: { type?: string; name?: string; avatarUrl?: string };
  status?: string;
  detailScreen: string;
  detailReference: string;
  raw: TransactionItem & { currency?: string };
};

/** Fixed filters for a history of one kind, e.g. only money sent. */
export type HistoryPreset = {
  type?: string;
  direction?: 'all' | 'credit' | 'debit';
  title?: string;
};

export const defaultCategoryOptions: HistoryFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'wallet', label: 'Wallet' },
  { value: 'payments', label: 'Payments' },
  { value: 'banking', label: 'Banking' },
  { value: 'growth', label: 'Growth' },
];

export const defaultStatusOptions: HistoryFilterOption[] = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'completed', label: 'Completed' },
  { value: 'failed', label: 'Failed' },
];

export const defaultOrderOptions: HistoryFilterOption[] = [
  { value: 'latest', label: 'Newest first' },
  { value: 'oldest', label: 'Oldest first' },
];

// Only the balances: a payout in taka or pounds is listed under the balance it was paid from.
export const CURRENCY_OPTIONS = ['all', 'USD', 'USDT'];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export type Month = { year: number; month: number };

export const monthRange = ({ year, month }: Month) => {
  const pad = (value: number) => String(value).padStart(2, '0');
  const last = new Date(year, month + 1, 0).getDate();
  return { from: `${year}-${pad(month + 1)}-01`, to: `${year}-${pad(month + 1)}-${pad(last)}` };
};

export const shiftMonth = ({ year, month }: Month, by: number): Month => {
  const date = new Date(year, month + by, 1);
  return { year: date.getFullYear(), month: date.getMonth() };
};

export const QUICK_FILTERS: Array<{ key: string; label: string; direction: string; status: string }> = [
  { key: 'all', label: 'All', direction: 'all', status: 'all' },
  { key: 'in', label: 'Money in', direction: 'credit', status: 'all' },
  { key: 'out', label: 'Money out', direction: 'debit', status: 'all' },
  { key: 'pending', label: 'Pending', direction: 'all', status: 'pending' },
];

export const knownDetailScreens = new Set([
  'TransactionDetailsScreen',
  'BankTransferTransactionDetailsScreen',
  'MfsTrackScreen',
]);

export const humanizeRemark = (value?: string) => {
  if (!value) return 'Transaction';
  return value.replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase());
};

export const historyIcon = (type?: string, direction?: string) => {
  const normalizedType = String(type ?? '').toLowerCase();
  if (normalizedType === 'add_money') return 'add-circle-outline';
  if (normalizedType === 'transfer') return direction === 'debit' ? 'send-outline' : 'download-outline';
  if (normalizedType === 'request_money') return 'hand-right-outline';
  if (normalizedType === 'make_payment') return 'card-outline';
  if (normalizedType === 'bill_pay') return 'receipt-outline';
  if (normalizedType === 'bank_transfer') return 'swap-horizontal-outline';
  if (normalizedType === 'airtime') return 'phone-portrait-outline';
  if (normalizedType === 'education_fee') return 'school-outline';
  if (normalizedType === 'donation') return 'heart-outline';
  if (normalizedType === 'gift_card') return 'gift-outline';
  if (normalizedType === 'mfs') return 'phone-portrait-outline';
  if (normalizedType === 'microfinance') return 'business-outline';
  if (normalizedType.startsWith('loan')) return 'cash-outline';
  if (normalizedType.startsWith('savings')) return 'wallet-outline';
  if (normalizedType.startsWith('investment')) return 'trending-up-outline';
  return 'wallet-outline';
};

export const dedupeRows = (rows: HistoryTransaction[]) => {
  const seen = new Set<string>();
  return rows.filter((item) => {
    if (seen.has(item.reference)) return false;
    seen.add(item.reference);
    return true;
  });
};

export const buildTransactionRouteParams = (item: HistoryTransaction) => {
  if (item.detailScreen === 'TransactionDetailsScreen') {
    return {
      txReference: item.detailReference || item.reference || undefined,
      preferRemoteDetails: Boolean(item.detailReference || item.reference),
      transaction: {
        ...item.raw,
        reference: item.raw.reference ?? item.detailReference ?? item.reference ?? undefined,
        trx: item.raw.trx ?? item.detailReference ?? item.reference ?? undefined,
        currency: item.currency,
      },
      // Lets the details screen draw the same picture straight away.
      look: {
        logoUrl: item.logoUrl,
        counterparty: item.counterparty,
        icon: item.icon,
        title: item.title,
      },
    };
  }

  const reference = item.detailReference || item.reference;
  return {
    reference: reference || undefined,
    id: reference || undefined,
  };
};

export const mapHistoryTransaction = (row: Record<string, any>, index: number): HistoryTransaction => {
  const reference = String(row.reference ?? row.trx ?? row.id ?? `tx-${index}`).trim();
  const direction = String(row.direction ?? '').toLowerCase() === 'debit' ? 'debit' : 'credit';
  const amount = Math.abs(Number(row.amount ?? row.net_amount ?? 0));
  const currency =
    String(row.currency ?? row.balance_currency ?? 'USD')
      .trim()
      .toUpperCase() || 'USD';
  const createdAt = String(row.created_at ?? row.posted_at ?? '').trim();
  const title = String(row.title ?? humanizeRemark(row.type ?? 'transaction')).trim() || 'Transaction';
  const subtitle =
    String(
      row.subtitle ??
        row.note ??
        row.counterparty?.name ??
        row.counterparty?.username ??
        row.counterparty?.mobile ??
        'Wallet activity',
    ).trim() || 'Wallet activity';
  const status = String(row.status ?? '').trim();
  const note = String(row.note ?? '').trim();
  const rawDetailScreen = String(row.detail_screen ?? 'TransactionDetailsScreen').trim() || 'TransactionDetailsScreen';
  const detailScreen = knownDetailScreens.has(rawDetailScreen) ? rawDetailScreen : 'TransactionDetailsScreen';
  const detailReference = String(row.detail_reference ?? reference).trim() || reference;

  return {
    id: String(row.id ?? reference),
    reference,
    title,
    subtitle,
    note: note || undefined,
    createdAt: createdAt || undefined,
    amount,
    signedAmount: direction === 'debit' ? -amount : amount,
    currency,
    direction,
    icon: String(row.icon ?? historyIcon(row.type, row.direction)).trim() || historyIcon(row.type, row.direction),
    logoUrl: String(row.logo_url ?? row.metadata?.logo_url ?? '').trim() || undefined,
    counterparty: row.counterparty
      ? {
          type:
            String(row.counterparty.type ?? '')
              .trim()
              .toUpperCase() || undefined,
          name: String(row.counterparty.name ?? row.counterparty.username ?? '').trim() || undefined,
          avatarUrl: String(row.counterparty.avatar_url ?? '').trim() || undefined,
        }
      : undefined,
    status: status || undefined,
    detailScreen,
    detailReference,
    raw: {
      trx: reference || undefined,
      trx_type: direction === 'debit' ? '-' : '+',
      amount,
      charge: row.fee ?? 0,
      total_amount: row.amount ?? amount,
      final_amount: row.net_amount ?? amount,
      remark: row.type ?? 'transaction',
      details: subtitle,
      status: status || undefined,
      status_text: status || undefined,
      created_at: createdAt || undefined,
      created_at_diff: createdAt ? new Date(createdAt).toLocaleString() : undefined,
      note: note || undefined,
      reference: reference || undefined,
      currency,
      other_data: {
        title,
        subtitle,
        note: note || undefined,
        message: String(row.provider_reference ?? '').trim() || undefined,
      },
    },
  };
};

/** What came in and went out; failed transactions moved nothing. */
export function totalsOf(rows: HistoryTransaction[]) {
  let totalIn = 0;
  let totalOut = 0;
  for (const item of rows) {
    if (statusTone(item.status) === 'danger') continue;
    if (item.direction === 'credit') totalIn += item.amount;
    else totalOut += item.amount;
  }
  return { total_in: totalIn, total_out: totalOut };
}

/**
 * Rows under their day, each day with its net movement when it stayed in one currency
 * and had more than one transaction that counted.
 */
export function dayGroupsOf(rows: HistoryTransaction[]) {
  const groups: Array<{ title: string; items: HistoryTransaction[]; total?: string }> = [];
  for (const item of rows) {
    const label = txDayLabel(parseTxDate(item.createdAt));
    const last = groups[groups.length - 1];
    if (last && last.title === label) last.items.push(item);
    else groups.push({ title: label, items: [item] });
  }
  for (const group of groups) {
    const counted = group.items.filter((item) => statusTone(item.status) !== 'danger');
    const currencies = new Set(counted.map((item) => item.currency));
    if (counted.length < 2 || currencies.size !== 1) continue;
    const net = counted.reduce((sum, item) => sum + item.signedAmount, 0);
    group.total = `${net < 0 ? '−' : net > 0 ? '+' : ''}${formatCurrencyAmount(Math.abs(net), counted[0].currency as any)}`;
  }
  return groups;
}
