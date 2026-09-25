import type { AppIconName } from '../../ui/AppIcon';
import type { AccountDetailsReply } from '../../lib/api/accountDetails';

/** Where a currency's account details stand, and what the person can do next. */

export const BENEFITS: Array<{ icon: AppIconName; title: string; body: string }> = [
  { icon: 'briefcase', title: 'Get paid like a local', body: 'Employers and clients abroad pay you by bank transfer.' },
  { icon: 'lightning', title: 'Lands in your balance', body: 'Money arrives straight in your NyZen wallet.' },
  { icon: 'shieldCheck', title: 'In your own name', body: 'The account is issued to you, not shared.' },
];

export const PURPOSES: Array<{ key: string; icon: AppIconName; label: string }> = [
  { key: 'freelancing', icon: 'laptop', label: 'Freelancing' },
  { key: 'salary', icon: 'briefcase', label: 'Salary' },
  { key: 'business', icon: 'store', label: 'Business' },
  { key: 'other', icon: 'moreCircle', label: 'Other' },
];

export const VOLUMES: Array<{ key: string; label: string }> = [
  { key: '0-1000', label: 'Up to $1k' },
  { key: '1000-5000', label: '$1k – $5k' },
  { key: '5000+', label: 'Over $5k' },
];

/** "25 Sept 2026", or '' for anything that isn't a date. */
export const formatDay = (value: unknown) => {
  const date = value ? new Date(String(value)) : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** The name and address the account is opened in, from the profile. */
export function accountHolder(user: any) {
  return {
    name: String(user?.name ?? '').trim() || [user?.firstname, user?.lastname].filter(Boolean).join(' ').trim(),
    address: [user?.address, user?.city, user?.state, user?.zip, user?.country_name ?? user?.country]
      .map((part: unknown) => (typeof part === 'string' ? part.trim() : ''))
      .filter(Boolean)
      .join(', '),
  };
}

export type KycState = 'ok' | 'pending' | 'required';

export type AccountDetailsState = {
  kyc: KycState;
  /** The details are out and can be shared. */
  issued: boolean;
  rejected: boolean;
  /** Asked for and not ready yet. */
  pending: boolean;
  underReview: boolean;
  /** This currency can't be opened yet. */
  unsupported: boolean;
  /** Issued, but the monthly fee hasn't been paid. */
  billingDue: boolean;
  suspended: boolean;
  /** Why an otherwise verified person can't open one yet, in the server's words. */
  eligibilityBlock: string;
  requestedAt: string;
  rejectionReason: string;
};

export function accountDetailsState(
  reply: AccountDetailsReply | undefined,
  fieldKeys: string[],
  kv: unknown,
): AccountDetailsState {
  const payload = reply?.account_details ?? null;
  const status = String(reply?.status ?? payload?.status ?? '').toLowerCase();
  const code = Number(kv ?? 0);
  const kyc: KycState = code === 1 ? 'ok' : code === 2 ? 'pending' : 'required';
  const issued = Boolean(payload && fieldKeys.some((key) => String(payload[key] ?? '').trim()));
  const rejected = !issued && /reject|declin|denied/.test(status);
  const eligibility = reply?.eligibility;
  return {
    kyc,
    issued,
    rejected,
    pending: !issued && !rejected && /pend|review|request|submit|process/.test(status),
    underReview: /review|process/.test(status),
    unsupported: status === 'unsupported',
    billingDue: issued && (status === 'payment_due' || status === 'suspended'),
    suspended: status === 'suspended',
    eligibilityBlock:
      kyc === 'ok' && eligibility && eligibility.can_open === false ? String(eligibility.message ?? '').trim() : '',
    requestedAt: formatDay(reply?.requested_at ?? payload?.requested_at),
    rejectionReason: String(reply?.rejection_reason ?? '').trim(),
  };
}

export type FooterAction = 'share' | 'soon' | 'sent' | 'verify' | 'verifying' | 'profile' | 'request' | 'retry';

/** The one thing the bottom button does, in order of what blocks what. */
export function footerActionFor(state: AccountDetailsState): FooterAction {
  if (state.issued) return 'share';
  if (state.unsupported) return 'soon';
  if (state.pending) return 'sent';
  if (state.kyc === 'required') return 'verify';
  if (state.kyc === 'pending') return 'verifying';
  if (state.eligibilityBlock) return 'profile';
  return state.rejected ? 'retry' : 'request';
}

/** "Bank name: …\nAccount number: …", for sharing all the details at once. */
export function detailsMessage(
  code: string,
  fields: Array<{ key: string; label: string }>,
  payload: Record<string, unknown>,
) {
  const lines = fields
    .map((field) => [field.label, String(payload[field.key] ?? '').trim()] as const)
    .filter(([, value]) => value)
    .map(([label, value]) => `${label}: ${value}`);
  return [`My ${code} account details`, ...lines].join('\n');
}
