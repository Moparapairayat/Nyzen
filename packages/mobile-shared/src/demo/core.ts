/** State, sample people and helpers that every demo route shares. */
import { demoProfilePhoto } from './media/demoProfilePhoto';
import type { ApiResponse, AuthData, AuthUser } from '../lib/api/types';
import { getActiveCurrency } from '../lib/money/currencyStore';

export type RequestConfig = {
  params?: Record<string, any>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  onUploadProgress?: (event: { loaded: number; total?: number }) => void;
};

export type Transaction = {
  reference: string;
  direction: 'debit' | 'credit';
  amount: number;
  fee: number;
  net_amount: number;
  total_debit?: number;
  currency?: string;
  type: string;
  status: string;
  created_at: string;
  description?: string;
  note?: string;
  counterparty?: Record<string, any>;
  metadata?: Record<string, any>;
  title?: string;
  logo_url?: string;
};

export type State = {
  token: string;
  refreshToken: string;
  user: AuthUser;
  biometricEnabled: boolean;
  loginChallengeId: string;
  registerRequestId: string;
  resetToken: string;
  notifications: Array<Record<string, any>>;
  notificationSettings: Record<string, any>;
  transactions: Transaction[];
  addMoneyIntents: Record<string, Record<string, any>>;
  nextIntent: number;
};

export const nowIso = () => new Date().toISOString();

export const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

// Demo-only imagery: placeholder portraits and favicon-sized brand logos, so
// the UI can be reviewed with realistic content without a backend.
export const demoAvatar = (path: string) => `https://randomuser.me/api/portraits/${path}.jpg`;

export const demoLogo = (domain: string) => `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;

export const DEMO_CONTACTS = [
  {
    username: 'alex',
    mobile: '01711112222',
    display_name: 'Alex Carter',
    avatar_url: demoAvatar('men/32'),
    country_code: 'US',
  },
  {
    username: 'sophia',
    mobile: '01722223333',
    display_name: 'Sophia Khan',
    avatar_url: demoAvatar('women/44'),
    country_code: 'GB',
  },
  {
    username: 'noah',
    mobile: '01733334444',
    display_name: 'Noah Rahman',
    avatar_url: demoAvatar('men/75'),
    country_code: 'BD',
  },
  {
    username: 'mia',
    mobile: '01744445555',
    display_name: 'Mia Hossain',
    avatar_url: demoAvatar('women/68'),
    country_code: 'AE',
  },
  {
    username: 'lucas',
    mobile: '01755556666',
    display_name: 'Lucas Ahmed',
    avatar_url: demoAvatar('men/46'),
    country_code: 'CA',
  },
];

export const makeMockReference = (prefix = 'T') => {
  const cleanPrefix =
    String(prefix || 'T')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 1)
      .toUpperCase() || 'T';
  const firstDigit = '23456789'[Math.floor(Math.random() * 8)] ?? '2';
  const pool = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tail = '';
  for (let index = 0; index < 10; index += 1) {
    tail += pool[Math.floor(Math.random() * pool.length)] ?? 'A';
  }
  return `${cleanPrefix}${firstDigit}${tail}`;
};

export const initialUser: AuthUser = {
  id: 1,
  firstname: 'Mopara',
  lastname: 'Pair Ayat',
  username: 'mopara',
  name: 'Mopara Pair Ayat',
  image_url: demoProfilePhoto,
  email: 'demo@nyzen.one',
  mobile: '01700000000',
  country_name: 'Bangladesh',
  country_code: 'BD',
  dial_code: '+880',
  balance: 12000,
  kv: 1,
  sv: 1,
  ev: 1,
  role: 'user',
  profile_complete_percent: 100,
  profile_completeness: {
    percent: 100,
    profile_complete: 1,
    next_step: 'ready',
    missing: [],
  },
};

export let state: State = {
  token: 'demo-access-token',
  refreshToken: 'demo-refresh-token',
  user: { ...initialUser },
  biometricEnabled: false,
  loginChallengeId: 'login-challenge-demo',
  registerRequestId: 'register-request-demo',
  resetToken: 'reset-token-demo',
  notifications: [
    { id: 1, title: 'Welcome', message: 'NyZen wallet is ready', created_at: nowIso() },
    { id: 2, title: 'Security tip', message: 'Enable biometric', created_at: nowIso() },
  ],
  notificationSettings: {
    push_enabled: true,
    email_enabled: true,
    sms_enabled: false,
    marketing_enabled: true,
    login_alerts: true,
    transaction_alerts: true,
    promo_alerts: false,
  },
  transactions: [
    {
      reference: makeMockReference('T'),
      direction: 'credit',
      amount: 1200,
      fee: 0,
      net_amount: 1200,
      type: 'transfer_receive',
      status: 'success',
      created_at: minutesAgo(18),
      note: 'Received money',
      counterparty: { type: 'USER', ...DEMO_CONTACTS[1], name: DEMO_CONTACTS[1].display_name },
    },
    {
      reference: makeMockReference('T'),
      direction: 'credit',
      amount: 2500,
      fee: 0,
      net_amount: 2500,
      type: 'add_money',
      status: 'success',
      created_at: minutesAgo(180),
      title: 'bKash',
      note: 'Wallet top up',
      logo_url: demoLogo('www.bkash.com'),
      counterparty: { type: 'SYSTEM', name: 'NyZen' },
    },
    {
      reference: makeMockReference('T'),
      direction: 'debit',
      amount: 400,
      fee: 0,
      net_amount: 400,
      type: 'transfer',
      status: 'success',
      created_at: minutesAgo(60 * 26),
      note: 'Sent money',
      counterparty: { type: 'USER', ...DEMO_CONTACTS[0], name: DEMO_CONTACTS[0].display_name },
    },
    {
      reference: makeMockReference('T'),
      direction: 'debit',
      amount: 9.99,
      fee: 0,
      net_amount: 9.99,
      type: 'bill_pay',
      status: 'success',
      created_at: minutesAgo(60 * 30),
      title: 'Spotify',
      note: 'Subscription renewal',
      logo_url: demoLogo('spotify.com'),
      counterparty: { type: 'MERCHANT', name: 'Spotify' },
    },
  ],
  addMoneyIntents: {},
  nextIntent: 1,
};

export const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value));

export const pathOnly = (url: string) => (String(url || '').split('?')[0] || '/').replace(/\/+$/, '') || '/';

export const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const ok = <T>(data: T): ApiResponse<T> => ({ status: 'success', remark: 'ok', data });

export const fail = (message: string, statusCode = 400): never => {
  const error = new Error(message) as Error & { response?: any };
  error.response = {
    status: statusCode,
    data: { status: 'error', remark: 'error', message: [message] },
  };
  throw error;
};

export const authData = (): AuthData => ({
  access_token: state.token,
  refresh_token: state.refreshToken,
  token_type: 'Bearer',
  expires_in: 3600,
  user: clone(state.user),
});

export const walletBalance = () => toNumber(state.user.balance, 0);

export const setWalletBalance = (value: number) => {
  const next = Math.max(0, Number(value.toFixed(2)));
  state.user = { ...state.user, balance: next };
  return next;
};

export const pushTx = (tx: Transaction) => {
  state.transactions.unshift(tx);
  return tx;
};

export const simpleReceipt = (reference: string) => ({
  receipt: {
    verification_hash: `VH-${reference}`,
    generated_at: nowIso(),
    url: 'nyzen-ui://receipt.pdf',
  },
});

// Demo balances: one per currency, like the backend's ledger. USD is the
// user's main balance (state.user.balance); rates are fixed for the demo.
export const DEMO_RATES: Record<string, number> = { USD: 1, EUR: 0.92, GBP: 0.79, BDT: 121.6 };

export const DEMO_SPREAD_PERCENT = 0.5;

export const demoOtherBalances: Record<string, number> = { EUR: 250, GBP: 0, BDT: 0 };

export const demoQuotes: Record<string, Record<string, any>> = {};

export const rateBetween = (from: string, to: string) => (DEMO_RATES[to] ?? 1) / (DEMO_RATES[from] ?? 1);

export const balanceOf = (code: string) => (code === 'USD' ? walletBalance() : toNumber(demoOtherBalances[code], 0));

export const setBalanceOf = (code: string, value: number) => {
  if (code === 'USD') return setWalletBalance(value);
  const next = Math.max(0, Number(value.toFixed(2)));
  demoOtherBalances[code] = next;
  return next;
};

export const demoMoney = (amount: number, currency: string) => ({
  amount: amount.toFixed(2),
  minor: Math.round(amount * 100),
  currency,
});

export const buildWalletSummary = () => {
  const active = getActiveCurrency();
  const activeBalance = balanceOf(active);
  let total = 0;
  const wallets = Object.keys(DEMO_RATES).map((code) => {
    const balance = balanceOf(code);
    const valueInActive = Number((balance * rateBetween(code, active)).toFixed(2));
    total += valueInActive;
    return {
      id: code,
      currency: code,
      available_balance: balance,
      balance,
      display_balance: valueInActive,
      rate_to_active: Number(rateBetween(code, active).toFixed(8)),
      is_active: code === active,
      is_enabled: true,
      is_opened: balance > 0 || code === active,
      source_currency: code,
    };
  });
  return {
    wallet: {
      available_balance: activeBalance,
      current_balance: activeBalance,
      ledger_balance: activeBalance,
      balance: activeBalance,
      currency: active,
      source_currency: active,
      source_balance: activeBalance,
    },
    active_currency: active,
    total_balance: Number(total.toFixed(2)),
    wallets,
    supported_currencies: Object.keys(DEMO_RATES).map((currency) => ({ currency })),
  };
};

export const makeDemoQuote = (payload: Record<string, any>) => {
  const from = String(payload.from_currency ?? '').toUpperCase();
  const to = String(payload.to_currency ?? '').toUpperCase();
  const sell = Number(toNumber(payload.amount, 0).toFixed(2));
  if (!DEMO_RATES[from] || !DEMO_RATES[to]) fail('This currency is not available for conversion.', 422);
  if (from === to) fail('Choose two different currencies.', 422);
  if (sell < 1) fail(`The smallest amount you can convert is 1.00 ${from}.`, 422);

  const mid = rateBetween(from, to);
  const atMid = Math.floor(sell * mid * 100) / 100;
  const fee = Math.ceil(atMid * DEMO_SPREAD_PERCENT) / 100;
  const buy = Number((atMid - fee).toFixed(2));
  const id = `demo-quote-${Date.now()}-${Math.round(Math.random() * 1e6)}`;
  const quote = {
    id,
    status: 'open',
    from_currency: from,
    to_currency: to,
    sell: demoMoney(sell, from),
    buy: demoMoney(buy, to),
    fee: demoMoney(fee, to),
    rate: (buy / sell).toFixed(8),
    mid_rate: mid.toFixed(8),
    spread_percent: DEMO_SPREAD_PERCENT.toFixed(2),
    expires_at: new Date(Date.now() + 30_000).toISOString(),
    expires_in: 30,
    converted_at: null as string | null,
  };
  demoQuotes[id] = { ...quote, expiresMs: Date.now() + 30_000 };
  return quote;
};

export const convertDemoQuote = (quoteId: string) => {
  const quote = demoQuotes[quoteId];
  if (!quote) fail('This quote was not found.', 422);
  if (quote.status === 'converted') return quote;
  if (Date.now() > quote.expiresMs) fail('This rate has expired. Get a new rate and try again.', 422);

  const from = quote.from_currency as string;
  const to = quote.to_currency as string;
  const sell = Number(quote.sell.amount);
  const buy = Number(quote.buy.amount);
  if (sell > balanceOf(from)) fail(`You don't have enough ${from} for this conversion.`, 422);

  setBalanceOf(from, balanceOf(from) - sell);
  setBalanceOf(to, balanceOf(to) + buy);
  const meta = { from_currency: from, to_currency: to, rate: quote.rate };
  for (const leg of [
    { direction: 'debit' as const, amount: sell, currency: from, note: `Converted to ${to}` },
    { direction: 'credit' as const, amount: buy, currency: to, note: `Converted from ${from}` },
  ]) {
    pushTx({
      reference: makeMockReference('T'),
      direction: leg.direction,
      amount: leg.amount,
      fee: 0,
      net_amount: leg.amount,
      currency: leg.currency,
      type: 'currency_convert',
      status: 'success',
      created_at: nowIso(),
      title: 'Currency Conversion',
      note: leg.note,
      metadata: meta,
      counterparty: { type: 'SYSTEM', name: 'NyZen' },
    });
  }
  quote.status = 'converted';
  quote.converted_at = nowIso();
  return quote;
};

// Starred recipients, keyed by username (or mobile when there is none).
export const demoFavorites = new Set<string>(['sophia', 'alex']);

export const recipientsFromTransactions = () => {
  const seen = new Set<string>();
  const rows: Array<Record<string, any>> = [];
  for (const tx of state.transactions) {
    const username = String(tx.counterparty?.username ?? '').trim();
    const mobile = String(tx.counterparty?.mobile ?? '').trim();
    const key = username || mobile;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rows.push({
      username: username || undefined,
      mobile: mobile || undefined,
      display_name: tx.counterparty?.name ?? (username ? `@${username}` : mobile),
      avatar_url: tx.counterparty?.avatar_url,
      country_code: tx.counterparty?.country_code,
      is_verified: true,
      is_favorite: demoFavorites.has(key),
    });
  }
  for (const contact of DEMO_CONTACTS) {
    if (seen.has(contact.username)) continue;
    seen.add(contact.username);
    rows.push({ ...contact, is_verified: true, is_favorite: demoFavorites.has(contact.username) });
  }
  return rows;
};

export const resolveRecipient = (identifierRaw: unknown) => {
  const identifier = String(identifierRaw ?? '').trim();
  if (!identifier) fail('Recipient identifier is required.', 422);
  const normalized = identifier.toLowerCase();
  const usernameCandidate = normalized.startsWith('@') ? normalized.slice(1) : normalized;
  const mobileCandidate = identifier.replace(/[^0-9+]/g, '');
  const recipients = recipientsFromTransactions();
  const existing = recipients.find((item) => {
    const username = String(item.username ?? '')
      .trim()
      .toLowerCase();
    const mobile = String(item.mobile ?? '').trim();
    if (username && (username === usernameCandidate || `@${username}` === normalized)) return true;
    if (mobile && (mobile === mobileCandidate || mobile.replace(/\D/g, '') === mobileCandidate.replace(/\D/g, ''))) {
      return true;
    }
    return false;
  });
  if (!existing) fail('Recipient not found.', 422);
  const matched = existing as Record<string, any>;
  const username = String(matched.username ?? '').trim();
  const mobile = String(matched.mobile ?? '').trim();

  return {
    id: `recipient-${username || mobile || identifier.toLowerCase()}`,
    username: username || undefined,
    mobile: mobile || undefined,
    display_name: String(matched.display_name ?? '').trim() || (username ? `@${username}` : mobile || 'Recipient'),
    avatar_url: matched.avatar_url,
    country_code: matched.country_code,
    is_verified: Boolean(matched.is_verified),
    is_favorite: Boolean(matched.is_favorite),
    type: 'USER',
  };
};

export const findTransaction = (reference: string) => state.transactions.find((item) => item.reference === reference);

/** What a route answers: a response, or nothing when the path isn't one of its own. */
export type DemoResult = ApiResponse<any> | undefined;

export type DemoRoutes = {
  get?: (path: string, params: Record<string, any>) => DemoResult;
  post?: (path: string, payload: Record<string, any>, config?: RequestConfig) => DemoResult;
};
