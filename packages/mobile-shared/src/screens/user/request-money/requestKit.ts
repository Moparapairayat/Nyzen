import type { AppIconName } from '../../../components/ui/AppIcon';
import type { CurrencyCode } from '../../../services/currencyStore';

type ThemeColors = typeof import('../../../components/ui/theme').lightColors;

/** The person on the other side of a request, as the screens pass it along. */
export type RequestContact = {
  name: string;
  phone: string;
  identifier?: string;
  username?: string;
  avatar_url?: string;
  is_verified?: boolean;
};

export const REQUEST_CURRENCIES: CurrencyCode[] = ['USD', 'EUR', 'GBP', 'BDT'];

export const CURRENCY_NAMES: Record<string, string> = {
  USD: 'US Dollar',
  EUR: 'Euro',
  GBP: 'British Pound',
  BDT: 'Bangladeshi Taka',
};

/** How long the other person has to answer before the request lapses. */
export const EXPIRY_OPTIONS = [
  { minutes: 60, short: '1 hour', long: 'in 1 hour' },
  { minutes: 720, short: '12 hours', long: 'in 12 hours' },
  { minutes: 1440, short: '1 day', long: 'in 1 day' },
  { minutes: 4320, short: '3 days', long: 'in 3 days' },
  { minutes: 10080, short: '7 days', long: 'in 7 days' },
];

export const DEFAULT_EXPIRY_MINUTES = 1440;

export const expiryLabel = (minutes: number) =>
  EXPIRY_OPTIONS.find((option) => option.minutes === minutes)?.short ?? `${Math.round(minutes / 60)} hours`;

/** Round amounts people commonly ask for, sized to the currency. */
export const quickAmounts = (currency: string) => (currency === 'BDT' ? [500, 1000, 2000, 5000] : [10, 25, 50, 100]);

export function flagForCurrency(currency: string): string {
  const code = currency.slice(0, 2).toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return '';
  return String.fromCodePoint(...[...code].map((char) => 127397 + char.charCodeAt(0)));
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatDateTime(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${hours}:${minutes}`;
}

/** "Just now", "12 min ago", "Yesterday", or a date. */
export function timeAgo(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  const seconds = Math.max(0, (Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h ago`;
  if (seconds < 172800) return 'Yesterday';
  return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
}

/** "Expires in 5 h", "Expires in 2 days", or "Expired". */
export function expiresIn(value?: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const seconds = (date.getTime() - Date.now()) / 1000;
  if (seconds <= 0) return 'Expired';
  if (seconds < 3600) return `Expires in ${Math.max(1, Math.floor(seconds / 60))} min`;
  if (seconds < 86400) return `Expires in ${Math.floor(seconds / 3600)} h`;
  const days = Math.floor(seconds / 86400);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

export type RequestStatus = 'pending' | 'paid' | 'declined' | 'expired';

export function requestStatus(raw?: string | null): RequestStatus {
  const value = String(raw ?? '').toUpperCase();
  if (value.includes('APPROV') || value.includes('PAID') || value.includes('COMPLET') || value.includes('SUCCESS')) {
    return 'paid';
  }
  if (value.includes('REJECT') || value.includes('DECLIN') || value.includes('CANCEL')) return 'declined';
  if (value.includes('EXPIR')) return 'expired';
  return 'pending';
}

export const STATUS_LABELS: Record<RequestStatus, string> = {
  pending: 'Pending',
  paid: 'Paid',
  declined: 'Declined',
  expired: 'Expired',
};

export function statusTone(status: RequestStatus, colors: ThemeColors, isDark: boolean) {
  switch (status) {
    case 'paid':
      return {
        color: colors.success,
        soft: isDark ? 'rgba(52,211,153,0.16)' : '#E3F4E8',
        icon: 'checkCircle' as AppIconName,
      };
    case 'declined':
      return {
        color: colors.danger,
        soft: isDark ? 'rgba(248,113,113,0.16)' : '#FDECEC',
        icon: 'closeCircle' as AppIconName,
      };
    case 'expired':
      return {
        color: colors.muted,
        soft: colors.surfaceAlt,
        icon: 'timer' as AppIconName,
      };
    default:
      return {
        color: isDark ? colors.warning : '#B45309',
        soft: isDark ? 'rgba(251,191,36,0.16)' : '#FEF3C7',
        icon: 'clock' as AppIconName,
      };
  }
}

export const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
