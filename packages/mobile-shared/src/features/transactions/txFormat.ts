/** How transactions read: their dates, their status, and their headline. */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** What a transaction shows as its picture. */
export type TransactionLook = {
  logoUrl?: string;
  counterparty?: { type?: string; name?: string; avatarUrl?: string };
  /** An Ionicons name, as the API sends it. */
  icon: string;
};

/** The fields a row needs; HistoryTransaction satisfies it. */
export type TransactionRowData = TransactionLook & {
  id: string;
  title: string;
  subtitle: string;
  note?: string;
  createdAt?: string;
  amount: number;
  currency: string;
  direction: 'credit' | 'debit';
  status?: string;
};

export function parseTxDate(value?: string): Date | null {
  if (!value) return null;
  const date = new Date(value.includes('T') ? value : value.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date;
}

export function txDayLabel(date: Date | null): string {
  if (!date) return 'Earlier';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((today - day) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  const sameYear = date.getFullYear() === now.getFullYear();
  return `${MONTHS[date.getMonth()]} ${date.getDate()}${sameYear ? '' : `, ${date.getFullYear()}`}`;
}

export function txClock(date: Date | null): string {
  if (!date) return '';
  const hours = date.getHours();
  return `${hours % 12 || 12}:${String(date.getMinutes()).padStart(2, '0')} ${hours < 12 ? 'AM' : 'PM'}`;
}

export function txDateTime(date: Date | null): string {
  if (!date) return '';
  return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()} · ${txClock(date)}`;
}

export type StatusTone = 'success' | 'warning' | 'danger';

export function statusTone(status?: string): StatusTone {
  const value = String(status ?? '').toLowerCase();
  if (/pending|processing|review|hold|initiated/.test(value)) return 'warning';
  if (/fail|reject|cancel|error|declin|revers/.test(value)) return 'danger';
  return 'success';
}

export function statusLabel(status?: string): string {
  const tone = statusTone(status);
  if (tone === 'warning') return 'Pending';
  if (tone === 'danger') return /cancel/.test(String(status).toLowerCase()) ? 'Canceled' : 'Failed';
  return 'Completed';
}

/** Between people, the person is the headline and the action the detail. */
export function transactionHeadline(tx: TransactionRowData): { title: string; subtitle: string } {
  const person = tx.counterparty?.type === 'USER' ? tx.counterparty.name : undefined;
  if (person) {
    return { title: person, subtitle: tx.note ?? (tx.direction === 'credit' ? 'Received money' : 'Sent money') };
  }
  return { title: tx.title, subtitle: tx.note ?? tx.subtitle };
}
