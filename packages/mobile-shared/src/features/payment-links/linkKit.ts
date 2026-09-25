// Payment links: shared shapes and helpers for the list, create and detail screens.

export const PAY_LINK_BASE = 'https://nyzen.one/pay';

export type LinkStatus = 'active' | 'paid' | 'expired' | 'inactive';

export type LinkPayment = {
  reference: string;
  payerName: string;
  amount: number;
  createdAt: string;
  viaWeb: boolean;
};

export type PaymentLink = {
  id: string;
  url: string;
  amount: number | null;
  currency: string;
  note: string;
  reusable: boolean;
  status: LinkStatus;
  expiresAt: string;
  createdAt: string;
  collected: number;
  paymentsCount: number;
  payments: LinkPayment[];
};

export const EXPIRY_OPTIONS: Array<{ days: number | null; label: string }> = [
  { days: 1, label: '1 day' },
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: null, label: 'Never' },
];

const toStatus = (value: unknown, expiresAt: string): LinkStatus => {
  const text = String(value ?? '').toLowerCase();
  if (/paid|complet|used/.test(text)) return 'paid';
  if (/expir/.test(text)) return 'expired';
  if (/inactiv|deactiv|cancel|disabl/.test(text)) return 'inactive';
  const expiry = expiresAt ? new Date(expiresAt) : null;
  if (expiry && !Number.isNaN(expiry.getTime()) && expiry.getTime() < Date.now()) return 'expired';
  return 'active';
};

/** Reads a payment link from whatever shape the API returns. */
export function mapPaymentLink(raw: any): PaymentLink {
  const id = String(raw?.id ?? raw?.slug ?? raw?.code ?? '').trim();
  const slug = String(raw?.slug ?? raw?.code ?? id).trim();
  const amount = Number(raw?.amount);
  const expiresAt = String(raw?.expires_at ?? '').trim();
  const payments: LinkPayment[] = (Array.isArray(raw?.payments) ? raw.payments : [])
    .filter((item: any) => item && typeof item === 'object')
    .map((item: any) => ({
      reference: String(item.reference ?? item.trx ?? item.id ?? '').trim(),
      payerName: String(item.payer_name ?? item.name ?? 'Someone').trim(),
      amount: Math.abs(Number(item.amount ?? 0)) || 0,
      createdAt: String(item.created_at ?? '').trim(),
      viaWeb: String(item.channel ?? item.source ?? '').toLowerCase() === 'web',
    }));
  return {
    id,
    url: String(raw?.url ?? raw?.link ?? '').trim() || `${PAY_LINK_BASE}/${slug}`,
    amount: Number.isFinite(amount) && amount > 0 ? amount : null,
    currency: String(raw?.currency ?? 'USD').toUpperCase(),
    note: String(raw?.note ?? raw?.title ?? raw?.description ?? '').trim(),
    reusable: Boolean(raw?.reusable ?? raw?.multi_use ?? false),
    status: toStatus(raw?.status, expiresAt),
    expiresAt,
    createdAt: String(raw?.created_at ?? '').trim(),
    collected: Math.abs(Number(raw?.collected ?? raw?.total_collected ?? 0)) || 0,
    paymentsCount: Number(raw?.payments_count ?? payments.length) || 0,
    payments,
  };
}

export const STATUS_LABELS: Record<LinkStatus, string> = {
  active: 'Active',
  paid: 'Paid',
  expired: 'Expired',
  inactive: 'Turned off',
};

export function formatLinkDate(value: string): string {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** "Expires 30 Sep", "Expired", or nothing for links that never expire. */
export function expiryText(link: PaymentLink): string {
  if (link.status === 'expired') return 'Expired';
  const day = formatLinkDate(link.expiresAt);
  return day ? `Expires ${day}` : '';
}

/** The message sent along with a link. */
export function shareMessage(link: PaymentLink, name: string, amountText: string | null): string {
  const what = link.note ? ` for ${link.note}` : '';
  const ask = amountText ? `${name} is asking you to pay ${amountText}${what}.` : `Pay ${name}${what}.`;
  return `${ask}\nPay securely with NyZen or any card:\n${link.url}`;
}

/** The link id in a scanned or pasted NyZen pay link ("https://nyzen.one/pay/abc123" → "abc123"). */
export function payLinkSlug(text: string): string | null {
  const match = String(text ?? '')
    .trim()
    .match(/^(?:nyzen:\/\/pay\/|(?:https?:\/\/)?(?:www\.)?nyzen\.(?:one|app)\/pay\/)([A-Za-z0-9@_-]+)/i);
  return match ? match[1] : null;
}
