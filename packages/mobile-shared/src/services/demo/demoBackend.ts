/**
 * Demo backend for UI/UX work without a server.
 *
 * Serves in-memory sample data for the API routes the screens call. It is only
 * reachable through demoFetch, which enables it in development builds when
 * EXPO_PUBLIC_DEMO_MODE=true. Release builds never route requests here.
 */
import { UI_ROUTES } from '../ui/routes';
import type { ApiResponse, AuthData, AuthUser } from '../ui/types';
import { getActiveCurrency } from '../currencyStore';
import { demoLandTaxLogo } from '../../media/demo/demoBillerLogos';
import { demoProfilePhoto } from '../../media/demo/demoProfilePhoto';

type RequestConfig = {
  params?: Record<string, any>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  onUploadProgress?: (event: { loaded: number; total?: number }) => void;
};

type Transaction = {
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

type State = {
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

const nowIso = () => new Date().toISOString();
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

// Demo-only imagery: placeholder portraits and favicon-sized brand logos, so
// the UI can be reviewed with realistic content without a backend.
const demoAvatar = (path: string) => `https://randomuser.me/api/portraits/${path}.jpg`;
const demoLogo = (domain: string) => `https://www.google.com/s2/favicons?domain=${domain}&sz=128`;

// Demo only: biller logos load straight from their public artwork, because the demo
// never reaches our own server. The real API serves our own copies from public/billers.
const DEMO_BILLER_LOGOS: Record<string, string> = {
  dpdc: 'https://play-lh.googleusercontent.com/_THi7mGGin47MA_xQYI-0GZTpbsDZs5fylSf3CNl7QEYYIKtE8ffCj-sqc-6utGsgvDO8oKhndlYke_sFsXKhA=w512-h512-rw',
  desco: 'https://play-lh.googleusercontent.com/IAcoKP_YuKSOD9Z-ML8-XrqkVsctEAN4fq0HdHzV8wg00xtniQPrnZYZ6wSnchk8CpfcNMHQe0C2M3t0c-DG=w512-h512-rw',
  nesco: 'https://play-lh.googleusercontent.com/WKIY_TOLwUoj3hM1Zo0pgStXnbFipvNioL5JYQc5NW1PWubYaYP2YKSLqOzy0-4ny6EZ3WOFD913CjM7a-8UiZk=w512-h512-rw',
  breb: 'https://images.seeklogo.com/logo-png/36/1/palli-bidyut-board-logo-png_seeklogo-369105.png',
  titas: 'https://upload.wikimedia.org/wikipedia/en/6/61/Titas_Gas_logo.png',
  dhaka_wasa: 'https://consumer-portal.dhakawasa.org/images/wasa_logo.jpg',
  land_tax: demoLandTaxLogo,
};

const withDemoLogos = (billers: Record<string, Record<string, unknown>[]>) =>
  Object.fromEntries(
    Object.entries(billers).map(([category, rows]) => [
      category,
      rows.map((row) => ({ ...row, logo_url: DEMO_BILLER_LOGOS[String(row.id)] ?? null })),
    ]),
  );

type DemoAirtimeOperator = {
  id: number;
  name: string;
  /** Number prefixes this operator answers to, where we know them. */
  prefixes?: string[];
  usdAmounts: number[];
  packs?: Array<{ usd: number; description: string }>;
  data?: boolean;
  minUsd: number;
  maxUsd: number;
};

/** Enough of the world's operators for the demo to behave like the real provider. */
const DEMO_AIRTIME: Record<
  string,
  { name: string; calling: string; currency: string; operators: DemoAirtimeOperator[] }
> = {
  BD: {
    name: 'Bangladesh',
    calling: '880',
    currency: 'BDT',
    operators: [
      { id: 101, name: 'Grameenphone', prefixes: ['013', '017'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      { id: 102, name: 'Robi', prefixes: ['018'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      { id: 103, name: 'Airtel Bangladesh', prefixes: ['016'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      { id: 104, name: 'Banglalink', prefixes: ['014', '019'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      { id: 105, name: 'Teletalk', prefixes: ['015'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      {
        id: 106,
        name: 'Grameenphone Data',
        prefixes: ['013', '017'],
        data: true,
        usdAmounts: [],
        minUsd: 0.8,
        maxUsd: 25,
        packs: [
          { usd: 0.8, description: '1 GB · 7 days' },
          { usd: 1.6, description: '3 GB · 30 days' },
          { usd: 3.2, description: '10 GB · 30 days' },
          { usd: 6.5, description: '25 GB · 30 days' },
        ],
      },
    ],
  },
  IN: {
    name: 'India',
    calling: '91',
    currency: 'INR',
    operators: [
      { id: 201, name: 'Airtel India', usdAmounts: [2, 4, 7, 12], minUsd: 0.5, maxUsd: 60 },
      { id: 202, name: 'Jio', usdAmounts: [2, 4, 7, 12], minUsd: 0.5, maxUsd: 60 },
      { id: 203, name: 'Vi India', usdAmounts: [2, 4, 7, 12], minUsd: 0.5, maxUsd: 60 },
    ],
  },
  PK: {
    name: 'Pakistan',
    calling: '92',
    currency: 'PKR',
    operators: [
      { id: 301, name: 'Jazz', usdAmounts: [2, 4, 8, 15], minUsd: 0.5, maxUsd: 60 },
      { id: 302, name: 'Zong', usdAmounts: [2, 4, 8, 15], minUsd: 0.5, maxUsd: 60 },
      { id: 303, name: 'Telenor Pakistan', usdAmounts: [2, 4, 8, 15], minUsd: 0.5, maxUsd: 60 },
    ],
  },
  US: {
    name: 'United States',
    calling: '1',
    currency: 'USD',
    operators: [
      { id: 401, name: 'AT&T', usdAmounts: [10, 20, 30, 50], minUsd: 5, maxUsd: 100 },
      { id: 402, name: 'T-Mobile US', usdAmounts: [10, 20, 30, 50], minUsd: 5, maxUsd: 100 },
      { id: 403, name: 'Verizon', usdAmounts: [10, 20, 30, 50], minUsd: 5, maxUsd: 100 },
    ],
  },
  GB: {
    name: 'United Kingdom',
    calling: '44',
    currency: 'GBP',
    operators: [
      { id: 501, name: 'EE', usdAmounts: [8, 13, 20, 30], minUsd: 5, maxUsd: 80 },
      { id: 502, name: 'Vodafone UK', usdAmounts: [8, 13, 20, 30], minUsd: 5, maxUsd: 80 },
      { id: 503, name: 'O2 UK', usdAmounts: [8, 13, 20, 30], minUsd: 5, maxUsd: 80 },
    ],
  },
  AE: {
    name: 'United Arab Emirates',
    calling: '971',
    currency: 'AED',
    operators: [
      { id: 601, name: 'Etisalat', usdAmounts: [6, 14, 28, 55], minUsd: 3, maxUsd: 100 },
      { id: 602, name: 'du', usdAmounts: [6, 14, 28, 55], minUsd: 3, maxUsd: 100 },
    ],
  },
  SA: {
    name: 'Saudi Arabia',
    calling: '966',
    currency: 'SAR',
    operators: [
      { id: 701, name: 'STC', usdAmounts: [8, 14, 27, 54], minUsd: 3, maxUsd: 100 },
      { id: 702, name: 'Mobily', usdAmounts: [8, 14, 27, 54], minUsd: 3, maxUsd: 100 },
    ],
  },
  MY: {
    name: 'Malaysia',
    calling: '60',
    currency: 'MYR',
    operators: [
      { id: 801, name: 'Maxis', usdAmounts: [3, 7, 12, 22], minUsd: 1, maxUsd: 60 },
      { id: 802, name: 'Celcom', usdAmounts: [3, 7, 12, 22], minUsd: 1, maxUsd: 60 },
    ],
  },
  PH: {
    name: 'Philippines',
    calling: '63',
    currency: 'PHP',
    operators: [
      { id: 901, name: 'Globe Telecom', usdAmounts: [2, 5, 9, 18], minUsd: 1, maxUsd: 50 },
      { id: 902, name: 'Smart', usdAmounts: [2, 5, 9, 18], minUsd: 1, maxUsd: 50 },
    ],
  },
  NG: {
    name: 'Nigeria',
    calling: '234',
    currency: 'NGN',
    operators: [
      { id: 1001, name: 'MTN Nigeria', usdAmounts: [2, 5, 10, 20], minUsd: 0.5, maxUsd: 50 },
      { id: 1002, name: 'Airtel Nigeria', usdAmounts: [2, 5, 10, 20], minUsd: 0.5, maxUsd: 50 },
      { id: 1003, name: 'Glo', usdAmounts: [2, 5, 10, 20], minUsd: 0.5, maxUsd: 50 },
    ],
  },
};

/** A dollar figure in the wallet's own money, rounded the way that currency reads. */
const demoWalletAmount = (usd: number) => {
  const active = getActiveCurrency();
  const value = usd * rateBetween('USD', active);
  return value >= 100 ? Math.round(value / 10) * 10 : Number(value.toFixed(2));
};

const serializeDemoOperator = (operator: DemoAirtimeOperator, countryCode: string) => {
  const active = getActiveCurrency();
  const packs = (operator.packs ?? []).map((pack) => ({
    amount: demoWalletAmount(pack.usd),
    description: pack.description,
  }));

  return {
    id: operator.id,
    name: operator.name,
    logo_urls: [],
    suggested_amounts: operator.usdAmounts.map(demoWalletAmount),
    fixed_amounts: packs.map((pack) => pack.amount),
    fixed_amount_details: packs,
    is_data_product: Boolean(operator.data),
    is_bundle_product: false,
    is_pin_product: false,
    denomination_type: operator.packs?.length ? 'FIXED' : 'RANGE',
    sender_currency_code: active,
    destination_currency_code: DEMO_AIRTIME[countryCode]?.currency ?? active,
    supports_local_amounts: true,
    wallet_currency: active,
    wallet_min_amount: demoWalletAmount(operator.minUsd),
    wallet_max_amount: demoWalletAmount(operator.maxUsd),
  };
};

type DemoRecharge = {
  trx: string;
  recipient: string;
  country_code: string;
  operator_id: number;
  operator_name: string;
  amount: number;
  wallet_currency: string;
  status: string;
  created_at: string;
};

let demoRecharges: DemoRecharge[] = [
  {
    trx: 'AIR-2210',
    recipient: '01711220334',
    country_code: 'BD',
    operator_id: 101,
    operator_name: 'Grameenphone',
    amount: 2,
    wallet_currency: 'USD',
    status: 'COMPLETED',
    created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  {
    trx: 'AIR-2199',
    recipient: '01812330221',
    country_code: 'BD',
    operator_id: 102,
    operator_name: 'Robi',
    amount: 4,
    wallet_currency: 'USD',
    status: 'COMPLETED',
    created_at: new Date(Date.now() - 11 * 86400000).toISOString(),
  },
];

/** "2 days ago" style, the way the API words it. */
const demoRelativeTime = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? '1 month ago' : `${months} months ago`;
};

const serializeDemoRecharges = () =>
  demoRecharges.map((row) => ({
    ...row,
    reference: row.trx,
    status_text: row.status === 'COMPLETED' ? 'Completed' : 'Processing',
    created_at_diff: demoRelativeTime(row.created_at),
    biller: row.operator_name,
    account_number: `${row.country_code}:${row.recipient}`,
    category: 'airtime',
  }));

type DemoSavedBiller = {
  id: number;
  category: string;
  biller_id: string;
  biller_name: string;
  account_number: string;
  customer_name: string | null;
  last_amount: number;
  last_paid_at: string;
};

// A few saved billers to start with, like an account that has paid bills before.
let demoSavedBillers: DemoSavedBiller[] = [
  { id: 1, category: 'electricity', biller_id: 'dpdc', biller_name: 'DPDC', account_number: '0148374521', customer_name: null, last_amount: 1850, last_paid_at: new Date(Date.now() - 3 * 86400000).toISOString() },
  { id: 2, category: 'internet', biller_id: 'link3', biller_name: 'Link3', account_number: 'L3-770082', customer_name: 'Mopara Pair Ayat', last_amount: 1500, last_paid_at: new Date(Date.now() - 9 * 86400000).toISOString() },
  { id: 3, category: 'gas', biller_id: 'titas', biller_name: 'Titas Gas', account_number: '2201907730', customer_name: 'Mopara Pair Ayat', last_amount: 1080, last_paid_at: new Date(Date.now() - 21 * 86400000).toISOString() },
];

const serializeSavedBillers = () =>
  [...demoSavedBillers]
    .sort((a, b) => b.last_paid_at.localeCompare(a.last_paid_at))
    .map((row) => ({ ...row, account_last4: row.account_number.slice(-4), nickname: null }));

const DEMO_CONTACTS = [
  { username: 'alex', mobile: '01711112222', display_name: 'Alex Carter', avatar_url: demoAvatar('men/32'), country_code: 'US' },
  { username: 'sophia', mobile: '01722223333', display_name: 'Sophia Khan', avatar_url: demoAvatar('women/44'), country_code: 'GB' },
  { username: 'noah', mobile: '01733334444', display_name: 'Noah Rahman', avatar_url: demoAvatar('men/75'), country_code: 'BD' },
  { username: 'mia', mobile: '01744445555', display_name: 'Mia Hossain', avatar_url: demoAvatar('women/68'), country_code: 'AE' },
  { username: 'lucas', mobile: '01755556666', display_name: 'Lucas Ahmed', avatar_url: demoAvatar('men/46'), country_code: 'CA' },
];

const DEMO_CARDS: Array<Record<string, any>> = [
  {
    id: 'demo-card-1',
    card_id: 'demo-card-1',
    name: 'NyZen Virtual',
    holder_name: 'MOPARA PAIR AYAT',
    valid_from: '09/26',
    valid_thru: '09/29',
    brand: 'visa',
    kind: 'Debit',
    last4: '6973',
    theme: 'nebula',
    balance: 1657,
    currency: 'USD',
    status: 'active',
    controls: { freeze_card: false, online_enabled: true, atm_enabled: false },
  },
  {
    id: 'demo-card-2',
    card_id: 'demo-card-2',
    name: 'NyZen Travel',
    holder_name: 'MOPARA PAIR AYAT',
    valid_from: '06/26',
    valid_thru: '06/30',
    brand: 'mastercard',
    kind: 'Debit',
    last4: '4576',
    theme: 'signature',
    balance: 320.5,
    currency: 'USD',
    status: 'active',
    controls: { freeze_card: true, online_enabled: true, atm_enabled: false },
  },
];
const makeMockReference = (prefix = 'T') => {
  const cleanPrefix = String(prefix || 'T')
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

const initialUser: AuthUser = {
  id: 1,
  firstname: 'Mopara',
  lastname: 'Pair Ayat',
  username: 'mopara',
  name: 'Mopara Pair Ayat',
  image_url: demoProfilePhoto,
  email: 'demo@nyzen.app',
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

let state: State = {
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
      direction: 'debit',
      amount: 15,
      fee: 0,
      net_amount: 15,
      type: 'gift_card',
      status: 'success',
      created_at: minutesAgo(95),
      title: 'Netflix',
      note: 'Gift card purchase',
      logo_url: demoLogo('netflix.com'),
      counterparty: { type: 'MERCHANT', name: 'Netflix' },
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


const DEMO_CARD_ACTIVITY: Array<Record<string, any>> = [
  { id: 'ctx-1', card_id: 'demo-card-1', merchant: 'Amazon', note: 'online_purchase', direction: 'debit', amount: 42.9, currency: 'USD', created_at: minutesAgo(40) },
  { id: 'ctx-2', card_id: 'demo-card-1', merchant: 'Uber', note: 'transport', direction: 'debit', amount: 12.4, currency: 'USD', created_at: minutesAgo(60 * 5) },
  { id: 'ctx-3', card_id: 'demo-card-1', merchant: 'Card top up', note: 'fund', direction: 'credit', amount: 500, currency: 'USD', created_at: minutesAgo(60 * 28) },
  { id: 'ctx-4', card_id: 'demo-card-1', merchant: 'Apple', note: 'subscription', direction: 'debit', amount: 2.99, currency: 'USD', created_at: minutesAgo(60 * 50) },
  { id: 'ctx-5', card_id: 'demo-card-2', merchant: 'Booking.com', note: 'travel', direction: 'debit', amount: 180, currency: 'USD', created_at: minutesAgo(60 * 70) },
];

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const pathOnly = (url: string) => (String(url || '').split('?')[0] || '/').replace(/\/+$/, '') || '/';
const serializeQuery = (params?: Record<string, any>) => {
  if (!params || typeof params !== 'object') return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.append(key, String(value));
  }
  const serialized = search.toString();
  return serialized ? `?${serialized}` : '';
};
const toNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const ok = <T,>(data: T): ApiResponse<T> => ({ status: 'success', remark: 'ok', data });

const fail = (message: string, statusCode = 400): never => {
  const error = new Error(message) as Error & { response?: any };
  error.response = {
    status: statusCode,
    data: { status: 'error', remark: 'error', message: [message] },
  };
  throw error;
};

const authData = (): AuthData => ({
  access_token: state.token,
  refresh_token: state.refreshToken,
  token_type: 'Bearer',
  expires_in: 3600,
  user: clone(state.user),
});

const walletBalance = () => toNumber(state.user.balance, 0);
const setWalletBalance = (value: number) => {
  const next = Math.max(0, Number(value.toFixed(2)));
  state.user = { ...state.user, balance: next };
  return next;
};

const pushTx = (tx: Transaction) => {
  state.transactions.unshift(tx);
  return tx;
};

const simpleReceipt = (reference: string) => ({
  receipt: {
    verification_hash: `VH-${reference}`,
    generated_at: nowIso(),
    url: 'nyzen-ui://receipt.pdf',
  },
});

// Demo balances: one per currency, like the backend's ledger. USD is the
// user's main balance (state.user.balance); rates are fixed for the demo.
const DEMO_RATES: Record<string, number> = { USD: 1, EUR: 0.92, GBP: 0.79, BDT: 121.6 };
const DEMO_SPREAD_PERCENT = 0.5;
const demoOtherBalances: Record<string, number> = { EUR: 250, GBP: 0, BDT: 0 };
const demoQuotes: Record<string, Record<string, any>> = {};

const rateBetween = (from: string, to: string) => (DEMO_RATES[to] ?? 1) / (DEMO_RATES[from] ?? 1);
const balanceOf = (code: string) => (code === 'USD' ? walletBalance() : toNumber(demoOtherBalances[code], 0));
const setBalanceOf = (code: string, value: number) => {
  if (code === 'USD') return setWalletBalance(value);
  const next = Math.max(0, Number(value.toFixed(2)));
  demoOtherBalances[code] = next;
  return next;
};
const demoMoney = (amount: number, currency: string) => ({
  amount: amount.toFixed(2),
  minor: Math.round(amount * 100),
  currency,
});

const buildWalletSummary = () => {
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

const makeDemoQuote = (payload: Record<string, any>) => {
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

const convertDemoQuote = (quoteId: string) => {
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
const demoFavorites = new Set<string>(['sophia', 'alex']);

const recipientsFromTransactions = () => {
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

const resolveRecipient = (identifierRaw: unknown) => {
  const identifier = String(identifierRaw ?? '').trim();
  if (!identifier) fail('Recipient identifier is required.', 422);
  const normalized = identifier.toLowerCase();
  const usernameCandidate = normalized.startsWith('@') ? normalized.slice(1) : normalized;
  const mobileCandidate = identifier.replace(/[^0-9+]/g, '');
  const recipients = recipientsFromTransactions();
  const existing = recipients.find((item) => {
    const username = String(item.username ?? '').trim().toLowerCase();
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

const findTransaction = (reference: string) => state.transactions.find((item) => item.reference === reference);

const handleGet = (path: string, params: Record<string, any>) => {
  if (path === UI_ROUTES.v2Auth.me) return ok({ user: clone(state.user) });
  if (path === UI_ROUTES.user.qrCode) {
    const username = String(state.user.username ?? 'mopara');
    return ok({
      qr: { value: `nyzen://pay?to=${encodeURIComponent(username)}` },
      wallet: { id: `W-${username}`, display_name: state.user.name, phone: state.user.mobile },
    });
  }
  if (path === UI_ROUTES.user.kycDiditSession) {
    const kv = Number(state.user.kv ?? 0);
    const status = kv === 1 ? 'Approved' : kv === 2 ? 'In Review' : kv === 3 ? 'Declined' : 'Not Started';
    return ok({ kyc_status: status.toLowerCase(), didit: { status, can_retry: kv === 3 } });
  }
  if (path === UI_ROUTES.v2Auth.securityStatus) {
    return ok({
      has_transaction_pin: true,
      biometric_enabled: state.biometricEnabled,
      two_factor_enabled: Boolean((state.user as any)?.two_factor_enabled ?? false),
      login_alerts: Boolean((state.notificationSettings as any)?.login_alerts ?? true),
    });
  }
  if (path === UI_ROUTES.app.countries) {
    return ok({
      countries: [
        { id: 1, name: 'Bangladesh', code: 'BD', dial_code: '+880', mobile_number_digit: 11 },
        { id: 2, name: 'United States', code: 'US', dial_code: '+1', mobile_number_digit: 10 },
      ],
      selected_country_code: String(state.user.country_code ?? 'BD'),
    });
  }

  if (path === UI_ROUTES.app.generalSetting) return ok({ app_name: 'NyZen', currency: 'USD' });
  if (path === UI_ROUTES.app.policies) return ok({ policies: [] });
  if (path === UI_ROUTES.app.faq) return ok({ faq: [] });
  if (path === UI_ROUTES.app.moduleSetting) return ok({ module_setting: { maintenance_mode: false } });

  if (path === UI_ROUTES.user.dashboard) {
    return ok({
      user: clone(state.user),
    });
  }

  if (path === UI_ROUTES.user.userInfo) return ok({ user: clone(state.user) });
  if (path === UI_ROUTES.user.walletSummary) return ok(buildWalletSummary());
  if (path === UI_ROUTES.user.fxRates) {
    const base = String(params.base ?? getActiveCurrency()).toUpperCase();
    return ok({
      base,
      spread_percent: DEMO_SPREAD_PERCENT.toFixed(2),
      rates: Object.keys(DEMO_RATES)
        .filter((code) => code !== base)
        .map((code) => ({
          currency: code,
          mid_rate: rateBetween(base, code).toFixed(8),
          rate: (rateBetween(base, code) * (1 - DEMO_SPREAD_PERCENT / 100)).toFixed(8),
        })),
    });
  }
  if (path === UI_ROUTES.user.walletRecipientRecent) return ok({ recipients: recipientsFromTransactions() });
  if (path === UI_ROUTES.user.walletRecipientFavorites) {
    return ok({ recipients: recipientsFromTransactions().filter((item) => item.is_favorite) });
  }
  if (path === UI_ROUTES.user.walletRecipientResolve) return ok({ recipient: resolveRecipient(params.identifier), fee: 0 });
  if (path === UI_ROUTES.user.walletTransferPreview) {
    const amount = toNumber(params.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const recipient = resolveRecipient(params.recipient);
    const currency = String(params.currency ?? getActiveCurrency()).toUpperCase();
    const fee = 0;
    const totalDebit = Number((amount + fee).toFixed(2));
    const availableBalance = balanceOf(currency);
    if (totalDebit > availableBalance) fail('Insufficient balance.', 422);
    return ok({
      recipient,
      quote: {
        currency,
        receiver_currency: currency,
        receiver_gets: Number(amount.toFixed(2)),
        amount: Number(amount.toFixed(2)),
        fee,
        total_debit: totalDebit,
        available_balance: Number(availableBalance.toFixed(2)),
        can_send: true,
      },
    });
  }
  if (path === UI_ROUTES.user.walletTransferHistory) {
    const page = Math.max(1, toNumber(params.page, 1));
    const limit = Math.max(1, toNumber(params.limit, 50));
    const rows = state.transactions.filter(
      (tx) => String(tx.type).toLowerCase() === 'transfer' && String(tx.direction).toLowerCase() === 'debit',
    );
    const start = (page - 1) * limit;
    const sliced = rows.slice(start, start + limit).map((tx) => {
      const amount = Number(tx.amount ?? 0);
      const fee = Number(tx.fee ?? 0);
      const netAmount = Number(tx.net_amount ?? amount);
      const counterpartyName =
        tx.counterparty?.name ??
        tx.counterparty?.username ??
        tx.counterparty?.mobile ??
        'Recipient';
      return {
        trx: tx.reference,
        trx_type: '-',
        amount: Math.abs(amount),
        charge: fee,
        total_amount: Math.abs(amount),
        final_amount: Math.abs(netAmount),
        remark: 'send_money',
        details: `Sent to ${counterpartyName}`,
        status: tx.status,
        status_text: tx.status,
        created_at: tx.created_at,
        created_at_diff: tx.created_at,
        note: tx.note,
        reference: tx.reference,
        other_data: {
          title: 'Send Money',
          subtitle: tx.note ?? tx.status,
          note: tx.note,
        },
      };
    });
    return ok({
      send_moneys: sliced,
      pagination: {
        current_page: page,
        last_page: Math.max(1, Math.ceil(rows.length / limit)),
        total: rows.length,
        per_page: limit,
      },
    });
  }

  if (path === UI_ROUTES.user.walletTransactions) {
    const page = Math.max(1, toNumber(params.page, 1));
    const limit = Math.max(1, toNumber(params.limit, 200));
    const type = String(params.type ?? '').trim().toUpperCase();
    const direction = String(params.direction ?? 'all').toLowerCase();
    const status = String(params.status ?? 'all').toLowerCase();
    const currency = String(params.currency ?? '').trim().toUpperCase();
    const search = String(params.search ?? '').trim().toLowerCase();
    const displayCurrency = String(params.display_currency ?? getActiveCurrency()).toUpperCase();
    const toneOf = (value: unknown) => {
      const text = String(value ?? '').toLowerCase();
      if (/pending|processing|initiated/.test(text)) return 'pending';
      if (/fail|reject|cancel/.test(text)) return 'failed';
      return 'completed';
    };
    let rows = state.transactions.filter((item: any) => {
      if (type && String(item.type).toUpperCase() !== type) return false;
      if (direction !== 'all' && String(item.direction).toLowerCase() !== direction) return false;
      if (status !== 'all' && toneOf(item.status) !== status) return false;
      if (currency && String(item.currency ?? 'USD').toUpperCase() !== currency) return false;
      if (search) {
        const haystack = [item.title, item.note, item.reference, item.counterparty?.name, item.counterparty?.username]
          .map((value) => String(value ?? '').toLowerCase())
          .join(' ');
        if (!haystack.includes(search)) return false;
      }
      return true;
    });
    if (String(params.order ?? 'latest') === 'oldest') rows = [...rows].reverse();
    // Totals in the currency the customer is looking at.
    const inDisplay = (item: any) =>
      Number(item.amount ?? 0) * rateBetween(String(item.currency ?? 'USD').toUpperCase(), displayCurrency);
    const totalIn = rows.filter((item: any) => item.direction === 'credit').reduce((sum, item) => sum + inDisplay(item), 0);
    const totalOut = rows.filter((item: any) => item.direction === 'debit').reduce((sum, item) => sum + inDisplay(item), 0);
    const start = (page - 1) * limit;
    return ok({
      summary: {
        display_currency: displayCurrency,
        total_in: Number(totalIn.toFixed(2)),
        total_out: Number(totalOut.toFixed(2)),
        net_flow: Number((totalIn - totalOut).toFixed(2)),
        total_count: rows.length,
        pending_count: rows.filter((item: any) => toneOf(item.status) === 'pending').length,
      },
      transactions: clone(rows.slice(start, start + limit)),
      pagination: {
        current_page: page,
        last_page: Math.max(1, Math.ceil(rows.length / limit)),
        total: rows.length,
        per_page: limit,
      },
    });
  }

  if (path.startsWith('/wallet/transactions/') && path.endsWith('/receipt')) {
    const reference = decodeURIComponent(path.split('/').slice(-2, -1)[0] ?? '');
    return ok(simpleReceipt(reference));
  }

  if (path.startsWith('/wallet/transactions/')) {
    const reference = decodeURIComponent(path.split('/').pop() ?? '');
    const tx = findTransaction(reference);
    if (!tx) fail('Transaction not found.', 404);
    const currentTx = tx as Transaction;
    return ok({
      transaction: {
        reference: currentTx.reference,
        direction: currentTx.direction,
        amount: currentTx.amount,
        fee: currentTx.fee,
        gross_amount: currentTx.amount,
        net_amount: currentTx.net_amount,
        type: currentTx.type,
        status: currentTx.status,
        created_at: currentTx.created_at,
        note: currentTx.note,
        currency: (currentTx as any).currency ?? 'USD',
        logo_url: (currentTx as any).logo_url ?? currentTx.metadata?.logo_url,
        metadata: currentTx.metadata ?? {},
      },
      source: {
        module: currentTx.type,
        id: currentTx.reference,
        status: currentTx.status,
        note: currentTx.note,
        extra: currentTx.metadata ?? {},
      },
      counterparty: currentTx.counterparty ?? {},
    });
  }

  if (path === UI_ROUTES.user.walletAddMoneyMethods) {
    return ok({
      methods: [
        {
          method_code: 'BKASH_PGW',
          currency: 'BDT',
          method: { name: 'bKash' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: 1,
          max_amount: 250000,
          fee_percent: 0,
          fee_fixed: 0,
        },
        {
          method_code: 'BKASH_PGW',
          currency: 'USD',
          method: { name: 'bKash' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: 1,
          max_amount: 2500,
          fee_percent: 0,
          fee_fixed: 0,
        },
        {
          method_code: 'BKASH_PGW',
          currency: 'EUR',
          method: { name: 'bKash' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: 1,
          max_amount: 2500,
          fee_percent: 0,
          fee_fixed: 0,
        },
        {
          method_code: 'BKASH_PGW',
          currency: 'GBP',
          method: { name: 'bKash' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: 1,
          max_amount: 2500,
          fee_percent: 0,
          fee_fixed: 0,
        },
        ...(['USD', 'EUR', 'GBP', 'BDT'] as const).map((currency) => ({
          method_code: 'CARD_GATEWAY',
          currency,
          method: { name: 'Card Payment' },
          provider: 'NyZen',
          estimated_settlement: 'Instant',
          min_amount: currency === 'BDT' ? 100 : 5,
          max_amount: currency === 'BDT' ? 250000 : 2500,
          fee_percent: 0,
          fee_fixed: 0,
        })),
      ].filter((method) => !params.currency || method.currency === String(params.currency).toUpperCase()),
      wallet: buildWalletSummary().wallet,
      image_path: '',
    });
  }
  if (path === UI_ROUTES.user.walletAddMoneyHistory) return ok({ histories: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.user.walletPaymentHistory) return ok({ make_payments: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.user.walletBillPayCreate) {
    return ok({
      categories: [
        { id: 'electricity', name: 'Electricity', icon: 'flash-outline', color: '#F97316', description: 'Postpaid and prepaid electricity bills in Bangladesh.' },
        { id: 'gas', name: 'Gas', icon: 'flame-outline', color: '#EF4444', description: 'Residential and commercial gas utility bills.' },
        { id: 'water', name: 'Water', icon: 'water-outline', color: '#0EA5E9', description: 'Water and city utility bills.' },
        { id: 'internet', name: 'Internet', icon: 'wifi-outline', color: '#6366F1', description: 'Bangladesh ISP and broadband subscriptions.' },
        { id: 'tv', name: 'TV', icon: 'tv-outline', color: '#22C55E', description: 'DTH and TV subscription bills.' },
        { id: 'government', name: 'Government fees', icon: 'document-text-outline', color: '#7C3AED', description: 'NID, passport, BRTA and land tax payments.' },
        { id: 'insurance', name: 'Insurance', icon: 'shield-checkmark-outline', color: '#2563EB', description: 'Life and general insurance premiums.' },
      ],
      billers: withDemoLogos({
        electricity: [
          { id: 'dpdc', name: 'DPDC', code: 'DPDC', account_label: 'Consumer Number', account_placeholder: 'Enter DPDC consumer number', field_hint: 'Use the consumer number printed on your DPDC bill.', min_amount: 100, max_amount: 50000, fee_bdt: 10, settlement_eta: 'Processing within 30 minutes', supports_billing_month: true },
          { id: 'desco', name: 'DESCO', code: 'DESCO', account_label: 'Customer Number', account_placeholder: 'Enter DESCO customer number', field_hint: 'Use your DESCO customer number exactly as printed.', min_amount: 100, max_amount: 50000, fee_bdt: 10, settlement_eta: 'Processing within 30 minutes', supports_billing_month: true },
          { id: 'nesco', name: 'NESCO', code: 'NESCO', account_label: 'Consumer Number', account_placeholder: 'Enter NESCO consumer number', field_hint: 'Use the consumer number from your NESCO invoice.', min_amount: 100, max_amount: 50000, fee_bdt: 10, settlement_eta: 'Processing within 30 minutes', supports_billing_month: true },
          { id: 'breb', name: 'BREB', code: 'BREB', account_label: 'Meter Number', account_placeholder: 'Enter BREB meter number', field_hint: 'Use the BREB meter number linked to your bill.', min_amount: 100, max_amount: 50000, fee_bdt: 12, settlement_eta: 'Processing within 45 minutes', supports_billing_month: true },
        ],
        gas: [
          { id: 'titas', name: 'Titas Gas', code: 'TITAS', account_label: 'Customer Code', account_placeholder: 'Enter Titas customer code', field_hint: 'Use the customer code printed on your Titas bill.', min_amount: 100, max_amount: 30000, fee_bdt: 10, settlement_eta: 'Processing within 30 minutes', supports_customer_name: true, supports_billing_month: true },
          { id: 'karnaphuli', name: 'Karnaphuli Gas', code: 'KGL', account_label: 'Customer Number', account_placeholder: 'Enter Karnaphuli customer number', field_hint: 'Use the customer number shown on the gas bill.', min_amount: 100, max_amount: 30000, fee_bdt: 10, settlement_eta: 'Processing within 45 minutes', supports_customer_name: true, supports_billing_month: true },
          { id: 'bakhrabad', name: 'Bakhrabad Gas', code: 'BGL', account_label: 'Customer Number', account_placeholder: 'Enter Bakhrabad customer number', field_hint: 'Use the customer number linked to your Bakhrabad account.', min_amount: 100, max_amount: 30000, fee_bdt: 10, settlement_eta: 'Processing within 45 minutes', supports_customer_name: true, supports_billing_month: true },
        ],
        water: [
          { id: 'dhaka_wasa', name: 'Dhaka WASA', code: 'DWASA', account_label: 'Customer Number', account_placeholder: 'Enter Dhaka WASA customer number', field_hint: 'Use the WASA customer number from your utility invoice.', min_amount: 50, max_amount: 20000, fee_bdt: 8, settlement_eta: 'Processing within 45 minutes', supports_customer_name: true, supports_billing_month: true },
          { id: 'chattogram_wasa', name: 'Chattogram WASA', code: 'CWASA', account_label: 'Holding Number', account_placeholder: 'Enter Chattogram WASA holding number', field_hint: 'Use the holding or customer number from your bill.', min_amount: 50, max_amount: 20000, fee_bdt: 8, settlement_eta: 'Processing within 45 minutes', supports_customer_name: true, supports_billing_month: true },
          { id: 'khulna_wasa', name: 'Khulna WASA', code: 'KWASA', account_label: 'Customer Number', account_placeholder: 'Enter Khulna WASA customer number', field_hint: 'Use the customer number printed on your Khulna WASA bill.', min_amount: 50, max_amount: 20000, fee_bdt: 8, settlement_eta: 'Processing within 45 minutes', supports_customer_name: true, supports_billing_month: true },
        ],
        internet: [
          { id: 'link3', name: 'Link3', code: 'LINK3', account_label: 'Customer ID', account_placeholder: 'Enter Link3 customer ID', field_hint: 'Use the customer ID from your ISP invoice or app.', min_amount: 200, max_amount: 15000, fee_bdt: 15, settlement_eta: 'Processing within 20 minutes', supports_customer_name: true },
          { id: 'amber_it', name: 'Amber IT', code: 'AMBERIT', account_label: 'Customer ID', account_placeholder: 'Enter Amber IT customer ID', field_hint: 'Use your Amber IT customer ID exactly as issued.', min_amount: 200, max_amount: 15000, fee_bdt: 15, settlement_eta: 'Processing within 20 minutes', supports_customer_name: true },
          { id: 'carnival', name: 'Carnival Internet', code: 'CARNIVAL', account_label: 'Customer ID', account_placeholder: 'Enter Carnival customer ID', field_hint: 'Use the customer identifier shown on your Carnival invoice.', min_amount: 200, max_amount: 15000, fee_bdt: 15, settlement_eta: 'Processing within 20 minutes', supports_customer_name: true },
          { id: 'dot_internet', name: 'Dot Internet', code: 'DOTINTERNET', account_label: 'Subscriber ID', account_placeholder: 'Enter Dot Internet subscriber ID', field_hint: 'Use the subscriber ID from your Dot Internet account.', min_amount: 200, max_amount: 15000, fee_bdt: 15, settlement_eta: 'Processing within 20 minutes', supports_customer_name: true },
          { id: 'btcl', name: 'BTCL', code: 'BTCL', account_label: 'Phone or client number', account_placeholder: 'Enter your BTCL client number', field_hint: 'The client number printed on your BTCL bill.', min_amount: 200, max_amount: 15000, fee_bdt: 15, settlement_eta: 'Processing within 30 minutes', supports_customer_name: true },
          { id: 'triangle', name: 'Triangle Services', code: 'TRIANGLE', account_label: 'Customer ID', account_placeholder: 'Enter Triangle customer ID', field_hint: 'The customer ID from your Triangle invoice.', min_amount: 200, max_amount: 15000, fee_bdt: 15, settlement_eta: 'Processing within 20 minutes', supports_customer_name: true },
          { id: 'adn_telecom', name: 'ADN Telecom', code: 'ADN', account_label: 'Customer ID', account_placeholder: 'Enter ADN customer ID', field_hint: 'The customer ID from your ADN Telecom invoice.', min_amount: 200, max_amount: 20000, fee_bdt: 15, settlement_eta: 'Processing within 20 minutes', supports_customer_name: true },
        ],
        tv: [
          { id: 'akash_dth', name: 'Akash DTH', code: 'AKASH', account_label: 'Subscriber ID', account_placeholder: 'Enter Akash subscriber ID', field_hint: 'Use the Akash subscriber ID shown in your account.', min_amount: 200, max_amount: 15000, fee_bdt: 12, settlement_eta: 'Processing within 20 minutes' },
          { id: 'realvu', name: 'RealVU', code: 'REALVU', account_label: 'Subscriber ID', account_placeholder: 'Enter RealVU subscriber ID', field_hint: 'Use the RealVU subscriber identifier from your invoice.', min_amount: 200, max_amount: 15000, fee_bdt: 12, settlement_eta: 'Processing within 20 minutes' },
        ],
        government: [
          { id: 'nid', name: 'NID Services', code: 'NID', account_label: 'NID number', account_placeholder: 'Enter your 10 or 17 digit NID number', field_hint: 'The number printed on your national ID card.', min_amount: 50, max_amount: 10000, fee_bdt: 15, settlement_eta: 'Processing within 1 hour', supports_customer_name: true },
          { id: 'passport', name: 'e-Passport fee', code: 'EPP', account_label: 'Application ID', account_placeholder: 'Enter your e-passport application ID', field_hint: 'The application ID on your e-passport slip.', min_amount: 1000, max_amount: 15000, fee_bdt: 20, settlement_eta: 'Processing within 1 hour', supports_customer_name: true },
          { id: 'brta', name: 'BRTA', code: 'BRTA', account_label: 'Vehicle registration number', account_placeholder: 'Enter your vehicle registration number', field_hint: 'As printed on your vehicle registration papers.', min_amount: 100, max_amount: 50000, fee_bdt: 20, settlement_eta: 'Processing within 1 hour', supports_customer_name: true },
          { id: 'land_tax', name: 'Land development tax', code: 'LDT', account_label: 'Holding number', account_placeholder: 'Enter your land holding number', field_hint: 'The holding number on your land tax receipt.', min_amount: 50, max_amount: 50000, fee_bdt: 15, settlement_eta: 'Processing within 1 hour', supports_customer_name: true },
        ],
        insurance: [
          { id: 'metlife', name: 'MetLife Bangladesh', code: 'METLIFE', account_label: 'Policy number', account_placeholder: 'Enter your MetLife policy number', field_hint: 'The policy number on your premium notice.', min_amount: 500, max_amount: 100000, fee_bdt: 20, settlement_eta: 'Processing within 1 hour', supports_customer_name: true, supports_billing_month: true },
          { id: 'green_delta', name: 'Green Delta Insurance', code: 'GDIC', account_label: 'Policy number', account_placeholder: 'Enter your Green Delta policy number', field_hint: 'The policy number on your premium notice.', min_amount: 500, max_amount: 100000, fee_bdt: 20, settlement_eta: 'Processing within 1 hour', supports_customer_name: true, supports_billing_month: true },
          { id: 'guardian_life', name: 'Guardian Life Insurance', code: 'GLIL', account_label: 'Policy number', account_placeholder: 'Enter your Guardian Life policy number', field_hint: 'The policy number on your premium notice.', min_amount: 500, max_amount: 100000, fee_bdt: 20, settlement_eta: 'Processing within 1 hour', supports_customer_name: true, supports_billing_month: true },
          { id: 'pragati_life', name: 'Pragati Life Insurance', code: 'PLIL', account_label: 'Policy number', account_placeholder: 'Enter your Pragati Life policy number', field_hint: 'The policy number on your premium notice.', min_amount: 500, max_amount: 100000, fee_bdt: 20, settlement_eta: 'Processing within 1 hour', supports_customer_name: true, supports_billing_month: true },
        ],
      }),
      recent_bills: state.transactions
        .filter((tx) => tx.type === 'bill_pay')
        .slice(0, 6)
        .map((tx, index) => ({
          bill_payment_id: `bill-${index + 1}`,
          trx: tx.reference,
          category: String(tx.metadata?.category ?? '').trim(),
          biller: String(tx.counterparty?.name ?? 'Biller').trim(),
          account_number: String(tx.metadata?.account_number ?? '').trim(),
          amount: Number(tx.metadata?.payout_amount ?? tx.amount ?? 0),
          currency: String(tx.metadata?.payout_currency ?? 'BDT'),
          created_at: tx.created_at,
          created_at_diff: tx.created_at,
        })),
      saved_billers: serializeSavedBillers(),
      payout_currency: 'BDT',
      source: {
        wallet: buildWalletSummary().wallet,
        wallets: [buildWalletSummary().wallet],
        supported_currencies: [{ currency: 'USD' }, { currency: 'BDT' }],
        active_currency: 'USD',
      },
    });
  }
  if (path === UI_ROUTES.user.walletBillPayPreview) {
    const amount = toNumber(params.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const currency = String(params.currency ?? 'USD').trim().toUpperCase() || 'USD';
    const feeBdt = 10;
    const fxRate = currency === 'BDT' ? 1 : 122;
    const sourceAmount = currency === 'BDT' ? amount : Number((amount / fxRate).toFixed(2));
    const sourceFee = currency === 'BDT' ? feeBdt : Number((feeBdt / fxRate).toFixed(2));
    const totalDebit = Number((sourceAmount + sourceFee).toFixed(2));
    if (totalDebit > walletBalance()) fail('Insufficient balance.', 422);
    return ok({
      category: { id: String(params.category ?? 'electricity'), name: String(params.category ?? 'Electricity') },
      biller: {
        id: String(params.biller_id ?? params.biller ?? 'dpdc'),
        name: String(params.biller ?? 'DPDC'),
        account_label: 'Customer Number',
      },
      customer_reference: {
        label: 'Customer Number',
        value: String(params.account_number ?? ''),
      },
      source: {
        wallet: {
          currency,
          available_balance: walletBalance(),
        },
        country_code: 'BD',
        payout_currency: 'BDT',
      },
      quote: {
        can_pay: true,
        available_balance: walletBalance(),
        source_currency: currency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        total_debit: totalDebit,
        payout_currency: 'BDT',
        payout_amount: amount,
        recipient_gets: amount,
        service_fee_bdt: feeBdt,
        fx_rate: fxRate,
        fx_label: currency === 'BDT' ? 'Paid directly from your BDT wallet balance.' : `1 ${currency} = ${fxRate} BDT`,
        settlement_eta: 'Processing within 30 minutes',
      },
    });
  }
  if (path === UI_ROUTES.user.walletBillPayHistory) {
    const rows = state.transactions
      .filter((tx) => tx.type === 'bill_pay')
      .map((tx, index) => ({
        id: index + 1,
        trx: tx.reference,
        reference: tx.reference,
        trx_type: '-',
        amount: Number(tx.amount ?? 0),
        charge: Number(tx.fee ?? 0),
        total_amount: Number(tx.metadata?.source_total_debit ?? tx.net_amount ?? tx.amount ?? 0),
        final_amount: Number(tx.metadata?.payout_amount ?? tx.amount ?? 0),
        currency: String(tx.currency ?? 'USD'),
        type: 'bill_pay',
        remark: 'bill_pay',
        status: String(tx.status ?? 'PROCESSING').toUpperCase(),
        status_text: String(tx.status ?? 'PROCESSING').toUpperCase(),
        created_at: tx.created_at,
        created_at_diff: tx.created_at,
        note: tx.note,
        bill_payment_id: `bill-${index + 1}`,
        category: String(tx.metadata?.category ?? '').trim(),
        biller: String(tx.counterparty?.name ?? 'Biller').trim(),
        account_number: String(tx.metadata?.account_number ?? '').trim(),
        source_currency: String(tx.metadata?.source_currency ?? tx.currency ?? 'USD'),
        source_amount: Number(tx.metadata?.source_amount ?? tx.amount ?? 0),
        source_fee: Number(tx.metadata?.source_fee ?? tx.fee ?? 0),
        source_total_debit: Number(tx.metadata?.source_total_debit ?? tx.net_amount ?? tx.amount ?? 0),
        payout_currency: String(tx.metadata?.payout_currency ?? 'BDT'),
        payout_amount: Number(tx.metadata?.payout_amount ?? tx.amount ?? 0),
        recipient_gets: Number(tx.metadata?.recipient_gets ?? tx.metadata?.payout_amount ?? tx.amount ?? 0),
        fx_label: String(tx.metadata?.fx_label ?? ''),
        settlement_eta: String(tx.metadata?.settlement_eta ?? 'Processing within 30 minutes'),
        timeline: Array.isArray(tx.metadata?.timeline) ? tx.metadata.timeline : [],
      }));
    return ok({ utility_bills: rows, pagination: { total: rows.length } });
  }
  if (path === UI_ROUTES.user.walletRequestMoneyHistory) return ok({ request_moneys: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.user.walletRequestMoneyReceivedHistory) {
    return ok({ requested_moneys: [], pagination: { total: 0 } });
  }
  if (path === UI_ROUTES.user.statements) {
    const month = toNumber(params.month, new Date().getMonth() + 1);
    const year = toNumber(params.year, new Date().getFullYear());
    const balance = walletBalance();
    return ok({
      month,
      year,
      period_start: `${year}-${String(month).padStart(2, '0')}-01T00:00:00.000Z`,
      period_end: `${year}-${String(month).padStart(2, '0')}-28T23:59:59.000Z`,
      total_credit_amount: 2500,
      total_debit_amount: 400,
      total_transaction_amount: 2900,
      total_transaction_count: state.transactions.length,
      starting_balance: Math.max(0, balance - 2100),
      current_balance: balance,
    });
  }

  if (path === UI_ROUTES.user.notificationSettings) return ok(clone(state.notificationSettings));
  if (path === UI_ROUTES.user.notifications) return ok({ notifications: clone(state.notifications) });

  if (path === UI_ROUTES.benefits.coupons) {
    return ok({
      coupons: [
        {
          id: 'coupon-1',
          code: 'SAVE10',
          coupon_code: 'SAVE10',
          title: 'Everyday Payment Saver',
          description: 'Use this coupon on eligible wallet payments.',
          badge: '10% Off',
          category: 'Payments',
          reward: 'Save up to USD 5 on wallet payments.',
          channel: 'Wallet payment',
          minSpend: 'Min spend: 20.00',
          min_amount: 20,
          status: 'Active',
          can_use: true,
          saved: false,
          redeem_count: 0,
          color: '#007A6C',
          expires: 'Available now',
        },
      ],
      meta: {
        summary: { all: 1, active: 1, expiring: 0, expired: 0, saved: 0, used: 0, ready_to_use: 1 },
        categories: ['Payments'],
      },
      recent_activity: [],
    });
  }
  if (path.startsWith('/benefits/coupons/')) {
    const couponId = decodeURIComponent(path.split('/').pop() ?? '');
    return ok({
      coupon: {
        id: couponId,
        code: 'SAVE10',
        coupon_code: 'SAVE10',
        title: 'Everyday Payment Saver',
        description: 'Use this coupon on eligible wallet payments.',
        badge: '10% Off',
        category: 'Payments',
        reward: 'Save up to USD 5 on wallet payments.',
        channel: 'Wallet payment',
        minSpend: 'Min spend: 20.00',
        min_amount: 20,
        status: 'Active',
        can_use: true,
        saved: false,
        redeem_count: 0,
        color: '#007A6C',
        expires: 'Available now',
      },
    });
  }
  if (path === UI_ROUTES.benefits.rewardsOverview) {
    return ok({
      summary: {
        total_points: 1240,
        available_points: 1240,
        points_this_month: 320,
        points_redeemed: 180,
        points_expiring: 120,
        next_tier_target: 5000,
        tier: 'Starter',
      },
      recent: [
        {
          id: 'rw-1',
          title: 'Bill Pay Reward',
          subtitle: 'Earned from a successful utility payment.',
          points: 40,
          type: 'earned',
        },
        {
          id: 'rw-2',
          title: 'Wallet Cashback',
          subtitle: 'Redeemed points to wallet cashback.',
          points: -100,
          type: 'redeemed',
        },
      ],
      ways_to_earn: [
        {
          id: 'mission-1',
          title: 'Pay 3 bills',
          subtitle: 'Complete three bill payments - 120 pts',
          icon: 'receipt-outline',
          points: 120,
        },
        {
          id: 'mission-2',
          title: 'Send your first transfer',
          subtitle: 'Complete one successful transfer - 50 pts',
          icon: 'swap-horizontal-outline',
          points: 50,
        },
      ],
    });
  }
  if (path === UI_ROUTES.benefits.rewardsHistory) {
    return ok({
      histories: [
        {
          id: 'rh-1',
          title: 'Bill Pay Reward',
          subtitle: 'Reward points posted to your balance.',
          points: 40,
          status: 'Earned',
          direction: 'credit',
          type: 'rewards_earn',
          created_at: '2026-03-10T10:15:00Z',
        },
        {
          id: 'rh-2',
          title: 'Rewards redeemed',
          subtitle: 'Points were redeemed for wallet cashback.',
          points: -100,
          status: 'Redeemed',
          direction: 'debit',
          type: 'rewards_redeem',
          created_at: '2026-03-09T08:10:00Z',
        },
      ],
    });
  }
  if (path === UI_ROUTES.benefits.rewardsRedeem) {
    return ok({
      available_points: 1240,
      currency: 'USD',
      rate: 0.01,
      rate_per_point: 0.01,
      rate_per_100_points: 1,
      rate_label: '100 points = 1.00 USD',
      policy: {
        can_redeem: true,
        blocked_reason: null,
        min_points_per_redeem: 100,
        max_points_per_redeem: 5000,
        daily_remaining_points: 10000,
      },
      options: [
        {
          id: 'redeem-1',
          title: 'Wallet Cashback',
          subtitle: 'Instant credit to your wallet balance',
          points: 100,
          value: '1.00 USD',
          eligible: true,
        },
        {
          id: 'redeem-2',
          title: 'Boosted Cashback',
          subtitle: 'Higher credit for larger redemption',
          points: 500,
          value: '5.00 USD',
          eligible: true,
        },
      ],
    });
  }
  if (path === UI_ROUTES.benefits.rewardsEarn) {
    return ok({
      missions: [
        {
          id: 'mission-1',
          title: 'Pay 3 bills',
          subtitle: 'Complete three successful bill payments - 120 pts',
          progress: 0.67,
          icon: 'receipt-outline',
          points: 120,
        },
        {
          id: 'mission-2',
          title: 'Finish 5 checkouts',
          subtitle: 'Make five successful NyZen payments - 150 pts',
          progress: 0.2,
          icon: 'card-outline',
          points: 150,
        },
      ],
      boosts: [
        {
          id: 'boost-1',
          title: 'Daily Spend',
          subtitle: 'Earn extra points on eligible daily payments.',
          icon: 'flash-outline',
        },
        {
          id: 'boost-2',
          title: 'Gift Card Boost',
          subtitle: 'Boosted rewards on selected gift cards.',
          icon: 'gift-outline',
        },
      ],
      total_progress: 44,
    });
  }

  if (path === UI_ROUTES.airtime.countries) {
    return ok({
      countries: Object.entries(DEMO_AIRTIME).map(([code, row]) => ({
        iso_name: code,
        name: row.name,
        calling_codes: [row.calling],
        currency_code: row.currency,
      })),
      provider: 'demo',
    });
  }
  if (path.startsWith('/airtime/operators-by-country/')) {
    const code = String(path.split('/').pop() ?? '').toUpperCase();
    const country = DEMO_AIRTIME[code];
    return ok({
      country: code,
      operators: (country?.operators ?? []).map((operator) => serializeDemoOperator(operator, code)),
      wallet_currency: getActiveCurrency(),
      provider: 'demo',
    });
  }
  if (path === UI_ROUTES.airtime.detectOperator) {
    const code = String(params?.country_code ?? '').toUpperCase();
    const phoneNumber = String(params?.phone_number ?? '').replace(/\D/g, '');
    const country = DEMO_AIRTIME[code];
    // Only the prefixes we know answer straight away; the rest are picked by hand.
    const matched = (country?.operators ?? []).find((operator) =>
      (operator.prefixes ?? []).some((prefix) => phoneNumber.startsWith(prefix)),
    );
    if (matched) {
      return ok({ matched: true, operator: serializeDemoOperator(matched, code), provider: 'demo' });
    }
    return ok({
      matched: false,
      operator: null,
      provider: 'demo',
      message: 'Operator could not be detected for this number. Select it manually.',
    });
  }
  if (path.startsWith('/airtime/verify-receipt')) return ok(simpleReceipt(`AIRTIME-${Date.now()}`));
  if (path === UI_ROUTES.airtime.history) {
    const records = serializeDemoRecharges();
    return ok({ histories: records, top_ups: records, pagination: { total: records.length } });
  }

  if (path === UI_ROUTES.tickets.list) return ok({ tickets: [], pagination: { total: 0 } });
  if (path.startsWith('/ticket/view/')) return ok({ ticket: { id: path.split('/').pop(), status: 'OPEN' }, replies: [] });
  if (path === UI_ROUTES.virtualCard.list) {
    return ok({ cards: clone(DEMO_CARDS), available_networks: ['visa', 'mastercard'] });
  }
  if (path === UI_ROUTES.virtualCard.transaction) {
    const cardId = String(params.card_id ?? '').trim();
    const rows = DEMO_CARD_ACTIVITY.filter((row) => !cardId || row.card_id === cardId);
    return ok({ transactions: clone(rows), pagination: { total: rows.length } });
  }
  if (path === UI_ROUTES.virtualCard.transactionExport) return ok({ url: 'nyzen-ui://export.csv' });
  if (path.startsWith('/virtual-card/transaction/')) {
    const id = decodeURIComponent(path.split('/').pop() ?? '');
    const row = DEMO_CARD_ACTIVITY.find((item) => item.id === id);
    const card = DEMO_CARDS.find((item) => item.card_id === row?.card_id);
    return ok({ transaction: row ? { ...clone(row), transaction_id: row.id, card_name: card?.name, status: row.status ?? 'completed' } : {} });
  }
  if (path.startsWith('/virtual-card/view/')) {
    const id = decodeURIComponent(path.split('/').pop() ?? '');
    return ok({ card: clone(DEMO_CARDS.find((card) => card.card_id === id || card.id === id) ?? {}) });
  }
  if (path === UI_ROUTES.giftCard.create)
    return ok({
      countries: [],
      selected_country: null,
      gift_cards: [],
      recent_purchases: [],
      source: {
        wallet: { available_balance: 0, currency: getActiveCurrency() },
        wallets: [],
        active_currency: getActiveCurrency(),
        supported_currencies: [],
      },
      default_sender: {},
    });
  if (path === UI_ROUTES.giftCard.preview)
    return ok({
      preview: {
        source_currency: getActiveCurrency(),
        source_amount: 0,
        source_fee: 0,
        source_total_debit: 0,
        recipient_total: 0,
        recipient_currency: 'USD',
      },
    });
  if (path === UI_ROUTES.giftCard.history) return ok({ gift_cards: [], summary: { count: 0, pending: 0, success: 0, total_debit: 0, currency: getActiveCurrency() } });
  if (path.startsWith('/gift-card/details/')) return ok({ gift_card: {} });
  if (path === UI_ROUTES.donation.create)
    return ok({
      campaigns: [],
      causes: [],
      recent_donations: [],
      source: {
        wallet: { available_balance: 0, currency: getActiveCurrency() },
        active_currency: getActiveCurrency(),
      },
      summary: {
        total_donated: 0,
        total_donated_currency: getActiveCurrency(),
        campaigns_supported: 0,
        donations_count: 0,
      },
    });
  if (path === UI_ROUTES.donation.preview)
    return ok({
      campaign: {},
      donor: {},
      quote: {
        source_currency: getActiveCurrency(),
        source_amount: 0,
        source_fee: 0,
        total_debit: 0,
        payout_currency: 'USD',
        payout_amount: 0,
        recipient_gets: 0,
        settlement_eta: 'Committed instantly',
      },
    });
  if (path === UI_ROUTES.donation.history) return ok({ donations: [], pagination: { total: 0 } });
  if (path.startsWith('/donation/details/')) return ok({ donation: {} });
  if (path === UI_ROUTES.remittance.create) {
    const activeCurrency = getActiveCurrency();
    return ok({
      corridors: [
        {
          id: 'rm-1',
          name: 'Bangladesh',
          country: 'Bangladesh',
          country_code: 'BD',
          currency: 'BDT',
          payout_currency: 'BDT',
          rate: `1 ${activeCurrency} = ${activeCurrency === 'BDT' ? '1.0000' : '122.3500'} BDT`,
          fx_rate: activeCurrency === 'BDT' ? 1 : 122.35,
          base_fee: 90,
          base_fee_currency: 'BDT',
          base_fee_source_amount: activeCurrency === 'BDT' ? 90 : 0.74,
          base_fee_source_currency: activeCurrency,
          eta: 'Processing within 60 minutes',
          color: '#16A34A',
          min_amount: 1000,
          max_amount: 300000,
          popular: true,
          fee_note: 'Manual compliance screening applies before payout release.',
          default_delivery_method: 'MOBILE_WALLET',
          supported_delivery_methods: ['BANK_DEPOSIT', 'MOBILE_WALLET', 'CASH_PICKUP'],
        },
      ],
      delivery_methods: [
        {
          code: 'BANK_DEPOSIT',
          label: 'Bank Deposit',
          description: 'Direct payout to the recipient bank account.',
          account_label: 'Account Number',
          account_placeholder: 'Enter recipient account number',
          provider_label: 'Bank Name',
          provider_placeholder: 'Enter recipient bank name',
          requires_provider: true,
          requires_phone: false,
          requires_address: false,
        },
        {
          code: 'MOBILE_WALLET',
          label: 'Mobile Wallet',
          description: 'Manual payout to a supported local wallet.',
          account_label: 'Wallet Number',
          account_placeholder: 'Enter recipient wallet number',
          provider_label: 'Wallet Provider',
          provider_placeholder: 'Enter wallet provider',
          requires_provider: true,
          requires_phone: true,
          requires_address: false,
        },
        {
          code: 'CASH_PICKUP',
          label: 'Cash Pickup',
          description: 'Recipient collects cash after manual payout approval.',
          account_label: 'Pickup Contact',
          account_placeholder: 'Enter recipient pickup contact',
          provider_label: 'Pickup Partner',
          provider_placeholder: 'Optional payout partner',
          requires_provider: false,
          requires_phone: true,
          requires_address: true,
        },
      ],
      purposes: ['Family Support', 'Salary Support', 'Education', 'Medical'],
      source: {
        wallet: {
          currency: activeCurrency,
          available_balance: walletBalance(),
        },
      },
      beneficiaries: [],
    });
  }
  if (path === UI_ROUTES.remittance.preview) {
    const sourceCurrency = String(params?.currency ?? getActiveCurrency()).toUpperCase();
    const payoutCurrency = 'BDT';
    const payoutAmount = toNumber(params?.amount, 0);
    const rate = sourceCurrency === 'BDT' ? 1 : 122.35;
    const payoutFee = 90 + payoutAmount * 0.0055;
    const sourceAmount = Number((payoutAmount / rate).toFixed(2));
    const sourceFee = Number((payoutFee / rate).toFixed(2));
    const totalDebit = Number((sourceAmount + sourceFee).toFixed(2));
    const quoteId = `rq-${Date.now()}`;
    const expiresAt = new Date(Date.now() + 90_000).toISOString();
    return ok({
      corridor: {
        id: 'rm-1',
        name: 'Bangladesh',
        country: 'Bangladesh',
        country_code: 'BD',
        currency: 'BDT',
        payout_currency: 'BDT',
      },
      delivery_method: {
        code: String(params?.delivery_method ?? 'MOBILE_WALLET').toUpperCase(),
        label: String(params?.delivery_method ?? 'Mobile Wallet'),
        account_label: 'Wallet Number',
        provider_label: 'Wallet Provider',
      },
      recipient: {
        recipient_name: params?.recipient_name,
        recipient_phone: params?.recipient_phone,
        recipient_address: params?.recipient_address,
        payout_account: params?.payout_account,
        masked_payout_account: `******${String(params?.payout_account ?? '').slice(-4)}`,
        payout_provider: params?.payout_provider,
      },
      source: {
        wallet: {
          currency: sourceCurrency,
          available_balance: walletBalance(),
          post_transfer_balance: Number((walletBalance() - totalDebit).toFixed(2)),
        },
      },
      quote: {
        quote_id: quoteId,
        expires_at: expiresAt,
        currency: sourceCurrency,
        source_currency: sourceCurrency,
        payout_currency: payoutCurrency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        total_debit: totalDebit,
        available_balance: walletBalance(),
        post_transfer_balance: Number((walletBalance() - totalDebit).toFixed(2)),
        recipient_gets: payoutAmount,
        payout_amount: payoutAmount,
        payout_fee: Number(payoutFee.toFixed(2)),
        payout_total: Number((payoutAmount + payoutFee).toFixed(2)),
        fx_rate: rate,
        fx_label:
          sourceCurrency === payoutCurrency
            ? 'No currency conversion required. BDT payout and wallet debit match.'
            : `1 ${sourceCurrency} = ${rate.toFixed(4)} BDT`,
        settlement_eta: 'Processing within 60 minutes',
        fee_note: '90.00 BDT + 0.55% remittance fee applies to this payout.',
      },
      quote_id: quoteId,
      expires_at: expiresAt,
    });
  }
  if (path === UI_ROUTES.remittance.history) return ok({ remittances: [] });
  if (path.startsWith('/remittance/details/')) return ok({ remittance: {} });
  if (path === UI_ROUTES.remittance.beneficiaries) return ok({ beneficiaries: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.loan.eligibility) {
    const currency = getActiveCurrency();
    return ok({
      eligibility: {
        eligible: true,
        country_code: 'BD',
        kyc_status: 'APPROVED',
        available_limit: 20000,
        available_limit_currency: 'BDT',
        wallet_credit_preview_amount: 163.54,
        wallet_credit_preview_currency: currency,
        recommended_tenure_months: 6,
        score: 748,
        has_active_loan: false,
        wallet_balance: walletBalance(),
        wallet_balance_currency: currency,
        message: 'You are pre-approved for Bangladesh-only NyZen credit offers.',
        tips: [
          'Keep wallet activity regular to improve future loan limits.',
          'Repay the next due amount on time to unlock larger offers.',
        ],
        missing_fields: [],
      },
    });
  }
  if (path === UI_ROUTES.loan.offers) {
    const currency = getActiveCurrency();
    return ok({
      eligibility: {
        eligible: true,
        country_code: 'BD',
        kyc_status: 'APPROVED',
        available_limit: 20000,
        available_limit_currency: 'BDT',
        wallet_credit_preview_amount: 163.54,
        wallet_credit_preview_currency: currency,
        recommended_tenure_months: 6,
        score: 748,
        has_active_loan: false,
        wallet_balance: walletBalance(),
        wallet_balance_currency: currency,
      },
      offers: [
        {
          id: 'loan_salary_advance_3m',
          label: 'Salary Advance',
          amount: 10000,
          currency: 'BDT',
          tenure_months: 3,
          monthly_installment: 3506.67,
          service_fee: 180,
          total_repayable: 10520,
          interest_rate: 1.8,
          wallet_credit_amount: 81.77,
          wallet_credit_currency: currency,
          recommended: true,
          is_eligible: true,
        },
        {
          id: 'loan_instant_cash_6m',
          label: 'Instant Cash',
          amount: 20000,
          currency: 'BDT',
          tenure_months: 6,
          monthly_installment: 3811.67,
          service_fee: 420,
          total_repayable: 22870,
          interest_rate: 2.1,
          wallet_credit_amount: 163.54,
          wallet_credit_currency: currency,
          recommended: true,
          is_eligible: true,
        },
      ],
    });
  }
  if (path === UI_ROUTES.loan.history) return ok({ histories: [] });
  if (path.startsWith('/loan/details/')) return ok({ loan: {} });
  if (path === UI_ROUTES.savings.create) {
    return ok({
      eligibility: { eligible: true, reason: 'Eligible to open a Bangladesh DPS savings plan.' },
      partners: [],
      tenures: [6, 12, 24, 36],
      active_plans: [],
      recent_activity: [],
      summary: { total_saved: 0, next_debit: null, expected_return: 0 },
    });
  }
  if (path === UI_ROUTES.savings.history) return ok({ savings_plans: [], histories: [], recent_activity: [], summary: { total_saved: 0, next_debit: null, expected_return: 0 } });
  if (path.startsWith('/savings/details/')) return ok({ savings_plan: {}, summary: { total_saved: 0, next_debit: null, expected_return: 0 } });
  if (path === UI_ROUTES.bankTransfer.create) {
    return ok({
      banks: [
        { id: 'usd-community-bank', name: 'Community Bank', code: 'CMNB', country: 'United States', country_code: 'US', currency: 'USD', swift_code: 'CMNBUS33' },
      ],
      channels: ['BANK'],
      beneficiaries: [],
      source: { wallet: { currency: 'USD', available_balance: walletBalance(), status: 'active' } },
      transfer_types: [
        { code: 'standard', label: 'Standard', description: 'Regular bank transfer.', settlement_eta: 'Same day', base_fee: 0.75, percent_fee: 0.0015, min_amount: 5, max_amount: 5000 },
        { code: 'priority', label: 'Priority', description: 'Faster payout for urgent transfers.', settlement_eta: 'Within 1 hour', base_fee: 1.25, percent_fee: 0.0025, min_amount: 5, max_amount: 10000 },
        { code: 'international', label: 'International', description: 'Cross-border payout with compliance review.', settlement_eta: '1-2 business days', base_fee: 6, percent_fee: 0.006, min_amount: 10, max_amount: 25000 },
      ],
    });
  }
  if (path === UI_ROUTES.bankTransfer.preview) {
    const amount = toNumber(params.amount, 0);
    const fee = Math.max(0.75, amount * 0.0015);
    const totalDebit = Number((amount + fee).toFixed(2));
    if (totalDebit > walletBalance()) fail('Insufficient balance.', 422);
    return ok({
      quote: {
        currency: String(params.currency ?? 'USD').toUpperCase(),
        amount,
        fee: Number(fee.toFixed(2)),
        total_debit: totalDebit,
        available_balance: walletBalance(),
        post_transfer_balance: Number((walletBalance() - totalDebit).toFixed(2)),
        settlement_eta: 'Same day',
        fee_note: '0.75 USD + 0.15% applied to this transfer.',
      },
      beneficiary: {
        account_name: params.account_name,
        account_number: params.account_number,
        masked_account_number: `**** ${String(params.account_number ?? '').slice(-4)}`,
      },
      source: {
        wallet: {
          currency: String(params.currency ?? 'USD').toUpperCase(),
          available_balance: walletBalance(),
          post_transfer_balance: Number((walletBalance() - totalDebit).toFixed(2)),
        },
      },
      transfer_type: {
        code: String(params.transfer_type ?? 'standard'),
        label: 'Standard',
      },
      bank: {
        id: params.bank_id,
        name: params.bank_name,
        code: params.bank_code,
      },
    });
  }
  if (path === UI_ROUTES.bankTransfer.history) return ok({ histories: [], pagination: { total: 0 } });
  if (path.startsWith('/bank-transfer/details/')) return ok({ transfer: {} });
  if (path === UI_ROUTES.bankTransfer.account) return ok({ accounts: [] });
  if (path.startsWith('/bank-transfer/account-details/')) return ok({ account: {} });
  if (path === UI_ROUTES.bankTransfer.beneficiaries) return ok({ beneficiaries: recipientsFromTransactions(), pagination: { total: 1 } });
  if (path === UI_ROUTES.investment.plan || path === UI_ROUTES.investment.history) return ok({ plans: [], investments: [] });
  if (path === UI_ROUTES.microfinance.create) {
    return ok({
      providers: [
        {
          id: 'brac-mf',
          code: 'BRAC_MF',
          name: 'BRAC Microfinance',
          location: 'Bangladesh',
          color: '#16A34A',
          account_label: 'Member ID',
          account_placeholder: 'Enter BRAC member ID',
          mobile_label: 'Registered Mobile Number',
          branch_label: 'Branch / Area Office',
          field_hint: 'Use the active BRAC member ID linked to the borrower profile.',
          min_amount: 100,
          max_amount: 50000,
          fee_bdt: 15,
          settlement_eta: 'Processing within 45 minutes',
          payment_types: ['Loan Installment', 'Savings Deposit', 'Insurance Premium'],
          quick_amounts: [500, 1000, 2000, 5000],
        },
      ],
      recent_profiles: [],
      payout_currency: 'BDT',
      active_currency: getActiveCurrency(),
      source: {
        wallet: { available_balance: walletBalance(), currency: getActiveCurrency() },
      },
    });
  }
    if (path === UI_ROUTES.microfinance.history) {
      const rows = state.transactions
        .filter((tx) => tx.type === 'microfinance')
        .map((tx, index) => ({
          id: index + 1,
          reference: tx.reference,
          trx: tx.reference,
          type: 'microfinance',
          status: tx.status,
          status_text: String(tx.status ?? '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()),
          amount: Number(tx.amount ?? 0),
          fee: Number(tx.fee ?? 0),
          charge: Number(tx.fee ?? 0),
          total_amount: Number(tx.metadata?.source_total_debit ?? tx.net_amount ?? tx.amount ?? 0),
          source_amount: Number(tx.metadata?.source_amount ?? tx.amount ?? 0),
          source_fee: Number(tx.metadata?.source_fee ?? tx.fee ?? 0),
          source_total_debit: Number(tx.metadata?.source_total_debit ?? tx.net_amount ?? tx.amount ?? 0),
          currency: String(tx.currency ?? getActiveCurrency()),
          source_currency: String(tx.metadata?.source_currency ?? tx.currency ?? getActiveCurrency()),
          payout_currency: String(tx.metadata?.payout_currency ?? 'BDT'),
          payout_amount: Number(tx.metadata?.payout_amount ?? tx.amount ?? 0),
          recipient_gets: Number(tx.metadata?.recipient_gets ?? tx.metadata?.payout_amount ?? tx.amount ?? 0),
          provider_name: String(tx.metadata?.provider_name ?? 'BRAC Microfinance'),
          provider_id: String(tx.metadata?.provider_id ?? 'brac-mf'),
          provider_location: 'Bangladesh',
          member_id: String(tx.metadata?.member_id ?? ''),
          member_name: String(tx.metadata?.member_name ?? ''),
          mobile_number: String(tx.metadata?.mobile_number ?? ''),
          masked_mobile_number: String(tx.metadata?.mobile_number ?? '').replace(/.(?=.{4})/g, '*'),
          national_id: String(tx.metadata?.national_id ?? ''),
          masked_national_id: String(tx.metadata?.national_id ?? '').replace(/.(?=.{4})/g, '*'),
          branch_name: String(tx.metadata?.branch_name ?? ''),
          payment_type: String(tx.metadata?.payment_type ?? 'Loan Installment'),
          fx_label: String(tx.metadata?.fx_label ?? ''),
          settlement_eta: String(tx.metadata?.settlement_eta ?? 'Processing within 45 minutes'),
          last_status_code: String(tx.metadata?.last_status_code ?? ''),
          last_status_note: String(tx.metadata?.last_status_note ?? ''),
          last_status_update_at: String(tx.metadata?.last_status_update_at ?? ''),
          note: tx.note,
          created_at: tx.created_at,
          created_at_diff: tx.created_at,
          timeline:
            tx.metadata?.timeline ??
            [
              {
                code: 'submitted',
                label: 'Submitted',
                description: 'Your microfinance payment request was received.',
                at: tx.created_at,
                state: 'done',
              },
              {
                code: 'member_validation',
                label: 'Member Validation',
                description: 'The member reference is being validated.',
                at: null,
                state: 'active',
              },
              {
                code: 'branch_processing',
                label: 'Branch Processing',
                description: 'The institution branch is processing the collection.',
                at: null,
                state: 'todo',
              },
              {
                code: 'completed',
                label: 'Completed',
                description: 'The payment will be marked settled once confirmed.',
                at: null,
                state: 'todo',
              },
            ],
        }));
      return ok({ micro_finances: clone(rows), pagination: { total: rows.length } });
    }
  if (path === UI_ROUTES.microfinance.preview) {
    const amount = Number(params.amount ?? 0);
    const feeBdt = 15;
    const sourceCurrency = String(params.currency ?? getActiveCurrency()).toUpperCase();
    const fxRate = sourceCurrency === 'BDT' ? 1 : 122.35;
    const sourceAmount = sourceCurrency === 'BDT' ? amount : Number((amount / fxRate).toFixed(2));
    const sourceFee = sourceCurrency === 'BDT' ? feeBdt : Number((feeBdt / fxRate).toFixed(2));
    const totalDebit = Number((sourceAmount + sourceFee).toFixed(2));
    return ok({
      provider: {
        id: params.provider_id ?? 'brac-mf',
        name: params.provider_name ?? 'BRAC Microfinance',
        location: 'Bangladesh',
      },
      member: {
        member_id: params.member_id,
        member_name: params.member_name,
        mobile_number: params.mobile_number,
        branch_name: params.branch_name,
        payment_type: params.payment_type,
      },
      quote: {
        source_currency: sourceCurrency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        total_debit: totalDebit,
        payout_currency: 'BDT',
        payout_amount: amount,
        recipient_gets: amount,
        fee_bdt: feeBdt,
        fx_rate: fxRate,
        fx_label: `1 ${sourceCurrency} = ${fxRate.toFixed(4)} BDT`,
        settlement_eta: 'Processing within 45 minutes',
        available_balance: walletBalance(),
        post_transfer_balance: Number((walletBalance() - totalDebit).toFixed(2)),
        payment_type: params.payment_type,
      },
    });
  }
    if (path.startsWith('/microfinance/details/')) {
      const reference = decodeURIComponent(path.split('/').pop() ?? '');
      const tx = findTransaction(reference);
      if (!tx) fail('Microfinance payment not found.', 404);
      const currentTx = tx as Transaction;
      return ok({
        micro_finance: {
          reference: currentTx.reference,
          trx: currentTx.reference,
          type: 'microfinance',
          status: currentTx.status,
          status_text: String(currentTx.status ?? '').replace(/[_-]+/g, ' ').replace(/\b\w/g, (char) => char.toUpperCase()),
          amount: Number(currentTx.amount ?? 0),
          fee: Number(currentTx.fee ?? 0),
          charge: Number(currentTx.fee ?? 0),
          total_amount: Number(currentTx.metadata?.source_total_debit ?? currentTx.net_amount ?? currentTx.amount ?? 0),
          source_amount: Number(currentTx.metadata?.source_amount ?? currentTx.amount ?? 0),
          source_fee: Number(currentTx.metadata?.source_fee ?? currentTx.fee ?? 0),
          source_total_debit: Number(currentTx.metadata?.source_total_debit ?? currentTx.net_amount ?? currentTx.amount ?? 0),
          currency: String(currentTx.currency ?? getActiveCurrency()),
          source_currency: String(currentTx.metadata?.source_currency ?? currentTx.currency ?? getActiveCurrency()),
          payout_currency: String(currentTx.metadata?.payout_currency ?? 'BDT'),
          payout_amount: Number(currentTx.metadata?.payout_amount ?? currentTx.amount ?? 0),
          recipient_gets: Number(currentTx.metadata?.recipient_gets ?? currentTx.metadata?.payout_amount ?? currentTx.amount ?? 0),
          provider_name: String(currentTx.metadata?.provider_name ?? 'BRAC Microfinance'),
          provider_id: String(currentTx.metadata?.provider_id ?? 'brac-mf'),
          provider_location: 'Bangladesh',
          member_id: String(currentTx.metadata?.member_id ?? ''),
          member_name: String(currentTx.metadata?.member_name ?? ''),
          mobile_number: String(currentTx.metadata?.mobile_number ?? ''),
          masked_mobile_number: String(currentTx.metadata?.mobile_number ?? '').replace(/.(?=.{4})/g, '*'),
          national_id: String(currentTx.metadata?.national_id ?? ''),
          masked_national_id: String(currentTx.metadata?.national_id ?? '').replace(/.(?=.{4})/g, '*'),
          branch_name: String(currentTx.metadata?.branch_name ?? ''),
          payment_type: String(currentTx.metadata?.payment_type ?? 'Loan Installment'),
          payment_type_label: String(currentTx.metadata?.payment_type ?? 'Loan Installment'),
          fx_label: String(currentTx.metadata?.fx_label ?? ''),
          settlement_eta: String(currentTx.metadata?.settlement_eta ?? 'Processing within 45 minutes'),
          last_status_code: String(currentTx.metadata?.last_status_code ?? ''),
          last_status_note: String(currentTx.metadata?.last_status_note ?? ''),
          last_status_update_at: String(currentTx.metadata?.last_status_update_at ?? ''),
          note: currentTx.note,
          created_at: currentTx.created_at,
          created_at_diff: currentTx.created_at,
          timeline:
            currentTx.metadata?.timeline ??
            [
              {
                code: 'submitted',
                label: 'Submitted',
                description: 'Your microfinance payment request was received.',
                at: currentTx.created_at,
                state: 'done',
              },
              {
                code: 'member_validation',
                label: 'Member Validation',
                description: 'The member reference is being validated.',
                at: null,
                state: 'active',
              },
              {
                code: 'branch_processing',
                label: 'Branch Processing',
                description: 'The institution branch is processing the collection.',
                at: null,
                state: 'todo',
              },
              {
                code: 'completed',
                label: 'Completed',
                description: 'The payment will be marked settled once confirmed.',
                at: null,
                state: 'todo',
              },
            ],
        },
      });
    }
  if (path === UI_ROUTES.education.create) {
    return ok({
      institutions: [
        {
          id: 'du',
          code: 'DU',
          name: 'University of Dhaka',
          location: 'Dhaka',
          color: '#1D4ED8',
          account_label: 'Student ID',
          account_placeholder: 'Enter student ID',
          field_hint: 'Use the official student ID.',
          min_amount: 500,
          max_amount: 150000,
          fee_bdt: 15,
          settlement_eta: 'Processing within 2 hours',
          supports_student_name: true,
          supports_program: true,
          supports_academic_session: true,
          fee_types: ['Tuition', 'Semester Fee', 'Hall Fee', 'Exam Fee'],
        },
      ],
      recent_payments: [],
      payout_currency: 'BDT',
      source: { wallet: { available_balance: walletBalance(), currency: 'USD' } },
      active_currency: 'USD',
    });
  }
  if (path === UI_ROUTES.education.preview) {
    const payoutAmount = Number(params.amount ?? 0);
    const fee = 15;
    return ok({
      institution: {
        id: String(params.institution_id ?? 'du'),
        name: String(params.institution_name ?? 'University of Dhaka'),
      },
      student: {
        student_id: String(params.student_id ?? ''),
        student_name: params.student_name,
        program: params.program,
        academic_session: params.academic_session,
        fee_type: String(params.fee_type ?? 'Tuition'),
      },
      quote: {
        payout_currency: 'BDT',
        payout_amount: payoutAmount,
        recipient_gets: payoutAmount,
        source_currency: String(params.currency ?? 'USD').toUpperCase(),
        source_amount: payoutAmount,
        source_fee: fee,
        total_debit: payoutAmount + fee,
        available_balance: walletBalance(),
        post_transfer_balance: walletBalance() - (payoutAmount + fee),
        fx_rate: 1,
        fx_label: `1 ${String(params.currency ?? 'USD').toUpperCase()} = 1.00 BDT`,
        settlement_eta: 'Processing within 2 hours',
      },
    });
  }
  if (path === UI_ROUTES.education.history) return ok({ education_fees: [] });
  if (path.startsWith('/education-fee/details/')) return ok({ education_fee: {} });

  if (path === '/dashboard/summary') {
    return ok({
      role: state.user.role,
      wallet_balance: walletBalance(),
      notifications: state.notifications.length,
      kyc_status: state.user.kv === 1 ? 'verified' : 'required',
    });
  }

  return ok({});
};

const handlePost = (path: string, payload: Record<string, any>, config?: RequestConfig) => {
  if (path === UI_ROUTES.user.walletRecipientFavorite) {
    const recipient = resolveRecipient(payload.recipient);
    const key = String(recipient.username ?? recipient.mobile ?? '').trim();
    if (payload.favorite) demoFavorites.add(key);
    else demoFavorites.delete(key);
    return ok({ recipient: { ...recipient, is_favorite: demoFavorites.has(key) } });
  }
  if (path === UI_ROUTES.user.kycDiditSession) {
    // No camera in the demo: the check passes straight away.
    state.user = {
      ...state.user,
      kv: 1,
      profile_completeness: { ...(state.user as any).profile_completeness, next_step: 'ready' },
    };
    return ok({ session_id: 'demo-kyc-session', kyc_status: 'approved', didit: { status: 'Approved' } });
  }
  if (path === UI_ROUTES.v2Auth.checkMobile) {
    // Only the demo people already "have" a number; any other one is free.
    const digits = String(payload.mobile_number ?? '').replace(/\D/g, '');
    const last10 = (value: string) => value.replace(/\D/g, '').slice(-10);
    const taken = [state.user.mobile, ...DEMO_CONTACTS.map((contact) => contact.mobile)].some(
      (mobile) => Boolean(mobile) && last10(String(mobile)) === last10(digits),
    );
    return ok({
      country_code: String(payload.country_code ?? '').trim().toUpperCase(),
      mobile_number: digits,
      phone: digits,
      available: !taken,
      expected_digits: null,
    });
  }
  if (path === UI_ROUTES.v2Auth.checkUsername) {
    const username = String(payload.username ?? '').trim();
    return ok({ username, available: username.toLowerCase() !== 'admin' });
  }
  if (path === UI_ROUTES.v2Auth.checkEmail || path === UI_ROUTES.v2Auth.registerDraftStatus) {
    return ok({ email: String(payload.email ?? '').trim().toLowerCase(), available: true, draft_exists: false, draft: null, resume: null, recoverable_existing_account: false });
  }
  if (path === UI_ROUTES.v2Auth.registerDraftReset) return ok({ ok: true, email: String(payload.email ?? '').trim().toLowerCase() });
  if (path === UI_ROUTES.v2Auth.updateRegisterDraft) return ok({ ok: true, draft: { ...payload, step: 'security_pin', expires_at: new Date(Date.now() + 10 * 60 * 1000).toISOString() } });
  if (path === UI_ROUTES.v2Auth.registerOtpStart) {
    state.registerRequestId = `register-request-${Date.now()}`;
    return ok({
      request_id: state.registerRequestId,
      sent_to: { email: String(payload.email ?? '').trim().toLowerCase(), phone: String(payload.phone ?? payload.mobile_number ?? '').trim() || undefined },
      expires_in_seconds: 300,
      resend_in_seconds: 30,
      remaining_resends: 5,
      remaining_attempts: 5,
      dev_codes: { email_otp: '123456', phone_otp: '123456' },
    });
  }
  if (path === UI_ROUTES.v2Auth.registerOtpVerify) return ok({ verification_token: `register-token-${Date.now()}`, expires_in_seconds: 600, draft: { step: 'security_pin' } });
  if (path === UI_ROUTES.v2Auth.register) {
    state.user = {
      ...state.user,
      firstname: payload.first_name ?? state.user.firstname,
      lastname: payload.last_name ?? state.user.lastname,
      username: payload.username ?? state.user.username,
      email: payload.email ?? state.user.email,
      mobile: payload.mobile_number ?? state.user.mobile,
      kv: 0,
      profile_completeness: { ...(state.user as any).profile_completeness, next_step: 'complete_kyc' },
    };
    state.token = `demo-access-${Date.now()}`;
    state.refreshToken = `demo-refresh-${Date.now()}`;
    return ok(authData());
  }
  if (path === UI_ROUTES.v2Auth.loginStart) {
    state.loginChallengeId = `login-challenge-${Date.now()}`;
    if (payload.email) state.user = { ...state.user, email: String(payload.email).trim().toLowerCase() };
    return ok({
      challenge_id: state.loginChallengeId,
      email: state.user.email,
      expires_in_seconds: 300,
      resend_in_seconds: 30,
      remaining_resends: 5,
      remaining_attempts: 5,
      next_step: 'email_otp',
      dev_code: '123456',
    });
  }
  if (path === UI_ROUTES.v2Auth.loginVerifyEmailOtp) return ok({ challenge_id: String(payload.challenge_id ?? state.loginChallengeId), next_step: 'pin', expires_in_seconds: 300 });
  if (path === UI_ROUTES.v2Auth.loginResendEmailOtp) {
    return ok({
      challenge_id: String(payload.challenge_id ?? state.loginChallengeId),
      email: state.user.email,
      expires_in_seconds: 300,
      resend_in_seconds: 30,
      remaining_resends: 5,
      remaining_attempts: 5,
      next_step: 'email_otp',
      dev_code: '123456',
    });
  }
  if (path === UI_ROUTES.v2Auth.login || path === UI_ROUTES.v2Auth.loginVerifyPin) {
    state.token = `demo-access-${Date.now()}`;
    state.refreshToken = `demo-refresh-${Date.now()}`;
    return ok(authData());
  }
  if (path === UI_ROUTES.v2Auth.refresh) {
    state.token = `demo-access-${Date.now()}`;
    return ok(authData());
  }
  if (path === UI_ROUTES.v2Auth.passwordResetStart || path === UI_ROUTES.v2Auth.pinResetStart) {
    return ok({
      reset_id: `${path === UI_ROUTES.v2Auth.pinResetStart ? 'pin' : 'password'}-reset-${Date.now()}`,
      sent_to: { email: String(payload.email ?? '').trim().toLowerCase() },
      expires_in_seconds: 300,
      resend_in_seconds: 30,
      remaining_resends: 5,
      remaining_attempts: 5,
      dev_code: '123456',
    });
  }
  if (path === UI_ROUTES.v2Auth.passwordResetVerify || path === UI_ROUTES.v2Auth.pinResetVerify) {
    state.resetToken = `reset-token-${Date.now()}`;
    return ok({ reset_token: state.resetToken, expires_in_seconds: 600 });
  }
  if (path === UI_ROUTES.v2Auth.passwordResetConfirm || path === UI_ROUTES.v2Auth.pinResetConfirm) return ok({ ok: true });
  if (path === UI_ROUTES.v2Auth.authentication) return ok({ sent_to: String(payload.phone ?? payload.email ?? payload.mobile_number ?? 'demo@nyzen.app'), channel: payload.channel ?? 'email' });
  if (path === UI_ROUTES.v2Auth.verifyOtp) return ok({ access_token: state.token, refresh_token: state.refreshToken, token_type: 'Bearer', user: clone(state.user) });
  if (path === UI_ROUTES.v2Auth.checkToken) return ok({ token: String(payload.token ?? state.token), user: clone(state.user) });
  if (path === UI_ROUTES.v2Auth.securityChangePassword || path === UI_ROUTES.v2Auth.securityChangePin) return ok({ ok: true });
  if (path === UI_ROUTES.v2Auth.securityBiometric) {
    state.biometricEnabled = Boolean(payload.enabled);
    return ok({ biometric_enabled: state.biometricEnabled });
  }
  if (path === UI_ROUTES.v2Auth.securityTwoFactor) {
    const enabled = Boolean(payload.enabled);
    state.user = { ...state.user, two_factor_enabled: enabled };
    return ok({ two_factor_enabled: enabled });
  }
  if (path === UI_ROUTES.v2Auth.logout) return ok({ ok: true });

  if (path === UI_ROUTES.user.profileSetting) {
    state.user = {
      ...state.user,
      ...payload,
      firstname: payload.firstname ?? payload.first_name ?? state.user.firstname,
      lastname: payload.lastname ?? payload.last_name ?? state.user.lastname,
    };
    return ok({ user: clone(state.user) });
  }
  if (path === UI_ROUTES.user.profileAvatarUpload) {
    const seed = Date.now();
    const mockUrl = `https://i.pravatar.cc/240?u=${seed}`;
    state.user = {
      ...state.user,
      image: mockUrl,
      avatar: mockUrl,
      image_url: mockUrl,
      profile_image: mockUrl,
      image_src: mockUrl,
    };
    return ok({
      message: 'Profile photo updated successfully.',
      avatar: {
        path: null,
        url: mockUrl,
      },
      user: clone(state.user),
    });
  }

  if (path === UI_ROUTES.user.deleteAccount) {
    return ok({ ok: true });
  }

  if (path === UI_ROUTES.user.notificationSettings) {
    state.notificationSettings = { ...state.notificationSettings, ...payload };
    return ok(clone(state.notificationSettings));
  }
  if (path.startsWith('/push-notifications/read/')) {
    const id = String(path.split('/').pop() ?? '');
    state.notifications = state.notifications.map((item) =>
      String(item.id) === id ? { ...item, read_at: nowIso() } : item,
    );
    return ok({ ok: true });
  }
  if (path === UI_ROUTES.user.notificationsReadAll) {
    const readAt = nowIso();
    state.notifications = state.notifications.map((item) => ({ ...item, read_at: readAt }));
    return ok({ ok: true });
  }
  if (path === UI_ROUTES.user.walletConvertQuote) return ok({ quote: makeDemoQuote(payload) });
  if (path === UI_ROUTES.user.walletConvert) {
    const conversion = convertDemoQuote(String(payload.quote_id ?? ''));
    return ok({ conversion, wallet: buildWalletSummary() });
  }
  if (path === UI_ROUTES.user.walletTransfer) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const currency = String(payload.currency ?? getActiveCurrency()).toUpperCase();
    if (amount > balanceOf(currency)) fail('Insufficient balance.', 422);
    const recipient = resolveRecipient(payload.recipient);
    const nextBalance = setBalanceOf(currency, balanceOf(currency) - amount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount,
      fee: 0,
      net_amount: amount,
      currency,
      type: 'transfer',
      status: 'success',
      created_at: nowIso(),
      note: payload.note,
      counterparty: {
        type: 'USER',
        username: recipient.username,
        mobile: recipient.mobile,
        name: recipient.display_name,
        avatar_url: recipient.avatar_url,
        country_code: recipient.country_code,
      },
    });
    return ok({ transaction: tx, wallet: { new_balance: nextBalance }, new_balance: nextBalance });
  }
  if (path === UI_ROUTES.user.walletDevFund) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const nextBalance = setWalletBalance(walletBalance() + amount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'credit',
      amount,
      fee: 0,
      net_amount: amount,
      type: 'add_money',
      status: 'success',
      created_at: nowIso(),
      note: payload.note ?? 'Dev fund',
      counterparty: { type: 'SYSTEM', name: 'NyZen' },
    });
    return ok({ transaction: tx, wallet: { new_balance: nextBalance }, new_balance: nextBalance });
  }
  if (path === UI_ROUTES.user.walletAddMoneyIntent) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const methodCode = String(payload.method_code ?? 'CARD_GATEWAY').trim().toUpperCase();
    const requestedCurrency = String(payload.currency ?? 'USD').trim().toUpperCase();
    const methods = [
      { method_code: 'BKASH_PGW', currency: 'BDT', min_amount: 1, max_amount: 250000 },
      { method_code: 'BKASH_PGW', currency: 'USD', min_amount: 1, max_amount: 2500 },
      { method_code: 'BKASH_PGW', currency: 'EUR', min_amount: 1, max_amount: 2500 },
      { method_code: 'BKASH_PGW', currency: 'GBP', min_amount: 1, max_amount: 2500 },
      { method_code: 'CARD_GATEWAY', currency: 'USD', min_amount: 5, max_amount: 2500 },
      { method_code: 'CARD_GATEWAY', currency: 'EUR', min_amount: 5, max_amount: 2500 },
      { method_code: 'CARD_GATEWAY', currency: 'GBP', min_amount: 5, max_amount: 2500 },
      { method_code: 'CARD_GATEWAY', currency: 'BDT', min_amount: 100, max_amount: 250000 },
    ];
    const selectedMethod =
      methods.find((item) => item.method_code === methodCode && item.currency === requestedCurrency)
      ?? methods.find((item) => item.method_code === methodCode);
    if (!selectedMethod) fail('Selected add money method is not available.', 422);
    const methodConfig = selectedMethod as (typeof methods)[number];
    if (amount < methodConfig.min_amount || amount > methodConfig.max_amount) {
      fail(
        `Amount must be between ${methodConfig.min_amount} and ${methodConfig.max_amount} ${methodConfig.currency}.`,
        422,
      );
    }
    const intentId = `intent-${state.nextIntent++}`;
    state.addMoneyIntents[intentId] = {
      amount,
      method_code: methodCode,
      currency: String(payload.currency ?? methodConfig.currency).toUpperCase(),
    };
    return ok({
      intent: {
        intent_id: intentId,
        status: 'PENDING',
        amount,
        method_code: state.addMoneyIntents[intentId].method_code,
        currency: state.addMoneyIntents[intentId].currency,
        created_at: nowIso(),
      },
      checkout: state.addMoneyIntents[intentId].checkout ?? { required: false, type: 'mock-confirm' },
    });
  }
  if (path.startsWith('/wallet/add-money/intent/') && !path.endsWith('/confirm')) {
    const parts = path.split('/').filter(Boolean);
    const intentId = decodeURIComponent(parts[parts.length - 1] ?? '');
    const intent = state.addMoneyIntents[intentId];
    if (!intent) fail('Add money intent not found.', 404);
    return ok({
      intent: {
        intent_id: intentId,
        status: intent.checkout ? 'PENDING' : 'PENDING',
        amount: intent.amount,
        currency: intent.currency,
        method_code: intent.method_code,
        created_at: nowIso(),
        expires_at: intent.checkout?.expires_at,
      },
      checkout: intent.checkout ?? { required: false, type: 'mock-confirm' },
    });
  }
  if (path.startsWith('/wallet/add-money/intent/') && path.endsWith('/confirm')) {
    const parts = path.split('/').filter(Boolean);
    const intentId = decodeURIComponent(parts[parts.length - 2] ?? '');
    const intent = state.addMoneyIntents[intentId];
    if (!intent) fail('Add money intent not found.', 404);
    const nextBalance = setWalletBalance(walletBalance() + intent.amount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'credit',
      amount: intent.amount,
      fee: 0,
      net_amount: intent.amount,
      type: 'add_money',
      status: 'success',
      created_at: nowIso(),
      note: payload.note ?? `Top up via ${intent.method_code}`,
      counterparty: { type: 'SYSTEM', name: intent.method_code },
    });
    delete state.addMoneyIntents[intentId];
    return ok({
      intent: { intent_id: intentId, status: 'CONFIRMED' },
      transaction: tx,
      new_balance: nextBalance,
      wallet: { new_balance: nextBalance },
    });
  }
  if (path === UI_ROUTES.user.walletPaymentCreate) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const discount = Math.max(0, toNumber(payload.coupon_discount, 0));
    const netAmount = Math.max(0, amount - discount);
    if (netAmount > walletBalance()) fail('Insufficient balance.', 422);
    const nextBalance = setWalletBalance(walletBalance() - netAmount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount,
      fee: 0,
      net_amount: netAmount,
      type: 'make_payment',
      status: 'success',
      created_at: nowIso(),
      note: payload.note,
      counterparty: { type: 'MERCHANT', name: String(payload.merchant ?? 'Merchant') },
      metadata: {
        coupon_code: payload.coupon_code,
        coupon_discount: discount,
        original_amount: payload.original_amount ?? amount,
      },
    });
    return ok({
      wallet: {
        payment: {
          payment_id: `payment-${Date.now()}`,
          amount,
          fee: 0,
          net_amount: netAmount,
          status: 'COMPLETED',
          created_at: tx.created_at,
          merchant: payload.merchant,
        },
        transaction: tx,
        new_balance: nextBalance,
      },
      receipt: simpleReceipt(tx.reference).receipt,
    });
  }
  if (path === UI_ROUTES.user.walletBillPaySavedDelete) {
    const ids = (Array.isArray(payload.ids) ? payload.ids : []).map((value: unknown) => Number(value));
    const before = demoSavedBillers.length;
    demoSavedBillers = demoSavedBillers.filter((row) => !ids.includes(row.id));
    return ok({ deleted: before - demoSavedBillers.length, saved_billers: serializeSavedBillers() });
  }
  if (path === UI_ROUTES.user.walletBillPayCreate) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const currency = String(payload.currency ?? 'USD').trim().toUpperCase() || 'USD';
    const feeBdt = 10;
    const fxRate = currency === 'BDT' ? 1 : 122;
    const sourceAmount = currency === 'BDT' ? amount : Number((amount / fxRate).toFixed(2));
    const sourceFee = currency === 'BDT' ? feeBdt : Number((feeBdt / fxRate).toFixed(2));
    const totalDebit = Number((sourceAmount + sourceFee).toFixed(2));
    if (totalDebit > walletBalance()) fail('Insufficient balance.', 422);
    const nextBalance = setWalletBalance(walletBalance() - totalDebit);
    // Like the real API: a paid bill is saved to pay again, once per account.
    const billerId = String(payload.biller_id ?? '').trim();
    const accountNumber = String(payload.account_number ?? '').trim();
    if (billerId && accountNumber) {
      const existing = demoSavedBillers.find((row) => row.biller_id === billerId && row.account_number === accountNumber);
      if (existing) {
        existing.last_amount = amount;
        existing.last_paid_at = nowIso();
      } else {
        demoSavedBillers.push({
          id: Math.max(0, ...demoSavedBillers.map((row) => row.id)) + 1,
          category: String(payload.category ?? '').trim(),
          biller_id: billerId,
          biller_name: String(payload.biller ?? billerId).trim(),
          account_number: accountNumber,
          customer_name: payload.customer_name ? String(payload.customer_name) : null,
          last_amount: amount,
          last_paid_at: nowIso(),
        });
      }
    }
    const timeline = [
      {
        code: 'submitted',
        label: 'Submitted',
        description: 'Your bill payment request was submitted successfully.',
        at: nowIso(),
        state: 'done',
      },
      {
        code: 'bill_validation',
        label: 'Bill Validation',
        description: 'NyZen is validating the biller and customer reference.',
        at: null,
        state: 'active',
      },
      {
        code: 'provider_processing',
        label: 'Provider Processing',
        description: 'The payment will be pushed to the selected Bangladesh biller.',
        at: null,
        state: 'todo',
      },
      {
        code: 'completed',
        label: 'Completed',
        description: 'The biller confirms the bill as paid.',
        at: null,
        state: 'todo',
      },
    ];
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount: sourceAmount,
      fee: sourceFee,
      net_amount: totalDebit,
      type: 'bill_pay',
      status: 'processing',
      created_at: nowIso(),
      note: payload.note,
      counterparty: { type: 'BILLER', name: String(payload.biller ?? 'Biller') },
      metadata: {
        category: payload.category,
        biller: String(payload.biller ?? 'Biller'),
        biller_id: String(payload.biller_id ?? payload.biller ?? 'biller'),
        account_number: payload.account_number,
        customer_name: payload.customer_name,
        billing_month: payload.billing_month,
        source_currency: currency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        source_total_debit: totalDebit,
        payout_currency: 'BDT',
        payout_amount: amount,
        recipient_gets: amount,
        fx_rate: fxRate,
        fx_label: currency === 'BDT' ? 'Paid directly from your BDT wallet balance.' : `1 ${currency} = ${fxRate} BDT`,
        settlement_eta: 'Processing within 30 minutes',
        timeline,
      },
    });
    return ok({
      wallet: {
        bill_payment: {
          bill_payment_id: `bill-${Date.now()}`,
          amount,
          bill_amount: amount,
          bill_currency: 'BDT',
          wallet_debit_amount: totalDebit,
          wallet_debit_currency: currency,
          fee: sourceFee,
          net_amount: amount,
          status: 'PROCESSING',
          status_text: 'Processing',
          created_at: tx.created_at,
          account_number: payload.account_number,
          biller: payload.biller,
          category: payload.category,
          timeline,
        },
        transaction: tx,
        new_balance: nextBalance,
      },
      preview: {
        source_currency: currency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        total_debit: totalDebit,
        payout_currency: 'BDT',
        payout_amount: amount,
        recipient_gets: amount,
        fx_rate: fxRate,
        fx_label: currency === 'BDT' ? 'Paid directly from your BDT wallet balance.' : `1 ${currency} = ${fxRate} BDT`,
        settlement_eta: 'Processing within 30 minutes',
      },
      receipt: simpleReceipt(tx.reference).receipt,
    });
  }
  if (path === UI_ROUTES.user.walletRequestMoneyCreate) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const request = {
      id: `request-${Date.now()}`,
      reference: `REQ-${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
      recipient: payload.recipient,
      counterparty: {
        display_name: payload.recipient,
        identifier: payload.recipient,
      },
      amount,
      total_amount: amount,
      currency: String(payload.currency ?? 'USD').toUpperCase(),
      note: payload.note,
      status: 'PENDING',
      status_text: 'Pending',
      created_at: nowIso(),
      expires_at: nowIso(),
    };
    return ok({
      request,
      request_money: request,
    });
  }
  if (path.startsWith('/wallet/request-money/') && path.endsWith('/respond')) {
    const status = String(payload.action ?? '').toLowerCase() === 'approve' ? 'APPROVED' : 'REJECTED';
    const requestId = decodeURIComponent(path.split('/').slice(-2, -1)[0] ?? '');
    return ok({
      request_id: requestId,
      action: payload.action,
      status,
      request: {
        id: requestId,
        reference: requestId,
        amount: 0,
        total_amount: 0,
        currency: 'USD',
        status,
        status_text: status === 'APPROVED' ? 'Paid' : 'Declined',
        responded_at: nowIso(),
      },
    });
  }
  if (path === UI_ROUTES.benefits.rewardsRedeemSubmit) {
    return ok({ redeemed: true, points: Math.max(0, toNumber(payload.points, 0)), option_id: payload.option_id });
  }
  if (path.startsWith('/benefits/coupons/') && path.endsWith('/save')) {
    const couponId = decodeURIComponent(path.split('/').slice(-2, -1)[0] ?? '');
    return ok({
      coupon: {
        id: couponId,
        code: 'SAVE10',
        coupon_code: 'SAVE10',
        title: 'Everyday Payment Saver',
        description: 'Use this coupon on eligible wallet payments.',
        badge: '10% Off',
        category: 'Payments',
        reward: 'Save up to USD 5 on wallet payments.',
        channel: 'Wallet payment',
        minSpend: 'Min spend: 20.00',
        min_amount: 20,
        status: 'Active',
        can_use: true,
        saved: true,
        redeem_count: 0,
        color: '#007A6C',
        expires: 'Available now',
      },
    });
  }
  if (path.startsWith('/benefits/coupons/') && path.endsWith('/apply')) {
    return ok({
      coupon: { id: decodeURIComponent(path.split('/').slice(-2, -1)[0] ?? ''), code: 'SAVE10', discount_amount: 10 },
      preview: Boolean(payload.preview),
      amount: toNumber(payload.amount, 0),
    });
  }
  if (path === UI_ROUTES.airtime.store) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    if (amount > walletBalance()) fail('Insufficient balance.', 422);
    const nextBalance = setWalletBalance(walletBalance() - amount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount,
      fee: 0,
      net_amount: amount,
      type: 'airtime',
      status: 'success',
      created_at: nowIso(),
      note: payload.note,
      counterparty: { type: 'OPERATOR', name: payload.operator_name, mobile: payload.phone_number },
    });
    const countryCode = String(payload.country_code ?? '').toUpperCase();
    demoRecharges = [
      {
        trx: tx.reference,
        recipient: String(payload.phone_number ?? ''),
        country_code: countryCode,
        operator_id: toNumber(payload.operator_id, 0),
        operator_name: String(payload.operator_name ?? 'Airtime'),
        amount,
        wallet_currency: getActiveCurrency(),
        status: 'COMPLETED',
        created_at: tx.created_at,
      },
      ...demoRecharges.filter((row) => row.recipient !== String(payload.phone_number ?? '')),
    ].slice(0, 10);

    return ok({
      wallet: {
        bill_payment: {
          bill_payment_id: `airtime-${Date.now()}`,
          amount,
          fee: 0,
          net_amount: amount,
          status: 'COMPLETED',
          status_text: 'Completed',
          created_at: tx.created_at,
          account_number: payload.phone_number,
        },
        transaction: tx,
        new_balance: nextBalance,
        new_balance_currency: getActiveCurrency(),
      },
      airtime: {
        provider: 'demo',
        provider_status: 'SUCCESSFUL',
        wallet_amount: amount,
        wallet_currency: getActiveCurrency(),
        delivered_amount: Number((amount * rateBetween(getActiveCurrency(), DEMO_AIRTIME[countryCode]?.currency ?? getActiveCurrency())).toFixed(2)),
        delivered_currency: DEMO_AIRTIME[countryCode]?.currency ?? getActiveCurrency(),
      },
      receipt: simpleReceipt(tx.reference).receipt,
    });
  }
  if (path === UI_ROUTES.tickets.create) return ok({ ticket: { id: `ticket-${Date.now()}`, subject: payload.subject ?? 'Support', status: 'OPEN' } });
  if (path === UI_ROUTES.tickets.upload) {
    if (config?.onUploadProgress) config.onUploadProgress({ loaded: 1, total: 1 });
    return ok({ file: { name: `attachment-${Date.now()}.png`, url: 'nyzen-ui://uploads/attachment.png' } });
  }
  if (path.startsWith('/ticket/reply/')) return ok({ ok: true });
  if (path.startsWith('/ticket/close/')) return ok({ ok: true });
  if (path === UI_ROUTES.virtualCard.store) {
    const issueFee = toNumber(payload.issue_fee, 10);
    const prefund = toNumber(payload.prefund_amount, 5);
    const total = issueFee + prefund;
    if (total > balanceOf('USD')) fail('Insufficient USD wallet balance for card issue and initial funding.', 422);
    setBalanceOf('USD', balanceOf('USD') - total);
    const now = new Date();
    const expiry = (years: number) =>
      `${String(now.getMonth() + 1).padStart(2, '0')}/${String((now.getFullYear() + years) % 100).padStart(2, '0')}`;
    const id = `demo-card-${Date.now()}`;
    const card = {
      id,
      card_id: id,
      name: String(payload.card_name ?? 'NyZen Card'),
      holder_name: String(payload.holder_name ?? state.user.name ?? 'NyZen member').toUpperCase(),
      valid_from: expiry(0),
      valid_thru: expiry(3),
      brand: String(payload.network ?? 'visa').toLowerCase().includes('master') ? 'mastercard' : 'visa',
      last4: String(Math.floor(1000 + Math.random() * 9000)),
      balance: prefund,
      currency: 'USD',
      status: 'active',
      theme: String(payload.theme ?? 'nebula'),
      controls: { freeze_card: false, online_enabled: true, atm_enabled: false },
    };
    DEMO_CARDS.unshift(card);
    return ok({ card: clone(card), charged: { issue_fee: issueFee, prefund_amount: prefund, total } });
  }
  if (path.startsWith('/virtual-card/add/fund/') || path.startsWith('/virtual-card/withdraw/')) {
    // Moves money between the USD balance and the card, as the real API does.
    const funding = path.startsWith('/virtual-card/add/fund/');
    const id = decodeURIComponent(path.split('/').pop() ?? '');
    const card = DEMO_CARDS.find((item) => item.card_id === id || item.id === id);
    if (!card) fail('Card not found.', 404);
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Enter a valid amount.', 422);
    if (funding && amount > balanceOf('USD')) fail('Insufficient USD wallet balance.', 422);
    if (!funding && amount > Number(card!.balance ?? 0)) fail('Amount is more than the card balance.', 422);
    setBalanceOf('USD', balanceOf('USD') + (funding ? -amount : amount));
    card!.balance = Number((Number(card!.balance ?? 0) + (funding ? amount : -amount)).toFixed(2));
    const transaction = {
      id: `ctx-${Date.now()}`,
      card_id: card!.card_id,
      merchant: funding ? 'Card top up' : 'Withdraw to wallet',
      note: payload.note ?? (funding ? 'fund' : 'withdraw'),
      direction: funding ? 'credit' : 'debit',
      amount,
      currency: 'USD',
      created_at: nowIso(),
    };
    DEMO_CARD_ACTIVITY.unshift(transaction);
    return ok({
      message: funding ? 'Card funded successfully.' : 'Card withdrawal completed successfully.',
      card: clone(card),
      transaction: clone(transaction),
    });
  }
  if (path.startsWith('/virtual-card/controls/')) {
    const id = decodeURIComponent(path.split('/').pop() ?? '');
    const card = DEMO_CARDS.find((item) => item.card_id === id || item.id === id);
    if (card && typeof payload?.freeze === 'boolean') {
      card.controls = { ...card.controls, freeze_card: payload.freeze };
    }
    return ok({ ok: true, controls: payload, card: clone(card ?? {}) });
  }
  if (path.startsWith('/virtual-card/cancel/')) return ok({ ok: true, status: 'CANCELLED' });
  if (path.startsWith('/virtual-card/confidential/')) {
    const id = decodeURIComponent(path.split('/').pop() ?? '');
    const card = DEMO_CARDS.find((item) => item.card_id === id || item.id === id);
    const last4 = String(card?.last4 ?? '1111');
    const prefix = String(card?.brand ?? '').includes('master') ? '5412 7534 0021' : '4111 2032 7788';
    return ok({ card: { card_number: `${prefix} ${last4}`, cvv: '274', valid_thru: String(card?.valid_thru ?? '12/30') } });
  }
  if (path.startsWith('/gift-card/purchase/'))
    return ok({
      gift_card: {
        id: `gift-${Date.now()}`,
        reference: makeMockReference('GFT'),
        transaction_id: makeMockReference('GFT'),
        status: 'success',
        status_text: 'Issued',
      },
      transaction: {},
      preview: {
        source_currency: getActiveCurrency(),
        source_amount: 0,
        source_fee: 0,
        source_total_debit: 0,
        recipient_total: 0,
        recipient_currency: 'USD',
      },
      new_balance: walletBalance(),
    });
  if (path === UI_ROUTES.donation.store)
    return ok({
      donation: { id: `donation-${Date.now()}`, status: 'SUCCESS' },
      transaction: {},
      preview: {},
      new_balance: 0,
    });
  if (path === UI_ROUTES.remittance.store) {
    const sourceCurrency = String(payload.currency ?? getActiveCurrency()).toUpperCase();
    const payoutAmount = toNumber(payload.amount, 0);
    const rate = sourceCurrency === 'BDT' ? 1 : 122.35;
    const payoutFee = 90 + payoutAmount * 0.0055;
    const sourceAmount = Number((payoutAmount / rate).toFixed(2));
    const sourceFee = Number((payoutFee / rate).toFixed(2));
    const totalDebit = Number((sourceAmount + sourceFee).toFixed(2));
    const nextBalance = setWalletBalance(walletBalance() - totalDebit);
    const reference = makeMockReference('RMT');
    const timeline = [
      { code: 'submitted', label: 'Submitted', description: 'NyZen received and secured your remittance request.', state: 'done', at: nowIso() },
      { code: 'compliance_review', label: 'Compliance Review', description: 'Recipient details and corridor compliance are being reviewed.', state: 'active', at: null },
      { code: 'partner_processing', label: 'Partner Processing', description: 'The payout partner will prepare the selected delivery method after approval.', state: 'todo', at: null },
      { code: 'delivered', label: 'Delivered', description: 'Processing within 60 minutes', state: 'todo', at: null },
    ];
    return ok({
      remittance: {
        remittance_id: `remittance-${Date.now()}`,
        amount: payoutAmount,
        payout_currency: 'BDT',
        wallet_debit_amount: totalDebit,
        wallet_debit_currency: sourceCurrency,
        charge: sourceFee,
        status: 'PENDING_REVIEW',
        status_text: 'Pending Review',
        created_at: nowIso(),
        recipient_name: payload.recipient_name,
        destination_country: 'Bangladesh',
        delivery_method: payload.delivery_method,
        timeline,
        quote_id: payload.quote_id,
      },
      transaction: {
        reference,
        trx: reference,
        timeline,
        status_logs: timeline,
      },
      new_balance: nextBalance,
      preview: {
        quote_id: payload.quote_id,
        source_currency: sourceCurrency,
        payout_currency: 'BDT',
        recipient_gets: payoutAmount,
        total_debit: totalDebit,
        source_fee: sourceFee,
        fx_rate: rate,
        fx_label: sourceCurrency === 'BDT' ? 'No currency conversion required. BDT payout and wallet debit match.' : `1 ${sourceCurrency} = ${rate.toFixed(4)} BDT`,
        settlement_eta: 'Processing within 60 minutes',
      },
      receipt: simpleReceipt(reference).receipt,
    });
  }
  if (path === UI_ROUTES.loan.apply) {
    const principalBdt = toNumber(payload.amount, 0);
    const creditCurrency = String(payload.currency ?? getActiveCurrency()).trim().toUpperCase() || 'USD';
    const creditAmount = creditCurrency === 'BDT' ? principalBdt : Number((principalBdt / 122.35).toFixed(2));
    const nextBalance = setWalletBalance(walletBalance() + creditAmount);
    return ok({
      loan: {
        id: `loan-${Date.now()}`,
        reference: makeMockReference('LN'),
        status: 'ACTIVE',
        status_text: 'Active',
        principal_bdt: principalBdt,
        principal_currency: 'BDT',
        wallet_credit_amount: creditAmount,
        wallet_credit_currency: creditCurrency,
        service_fee_bdt: 420,
        monthly_installment: 3811.67,
        total_repayable: 22870,
        next_due_at: nowIso(),
        created_at: nowIso(),
        timeline: [],
      },
      wallet: {
        new_balance: nextBalance,
      },
    });
  }
  if (path === UI_ROUTES.savings.preview) {
    const monthlyAmountBdt = toNumber(payload.monthly_amount_bdt, 0);
    return ok({
      partner: { id: String(payload.partner_id ?? 'brac-bank'), name: String(payload.partner_name ?? 'BRAC Bank DPS') },
      quote: {
        monthly_amount_bdt: monthlyAmountBdt,
        monthly_amount_wallet: monthlyAmountBdt,
        wallet_currency: getActiveCurrency(),
        tenure_months: toNumber(payload.tenure_months, 12),
        annual_rate: 6.8,
        total_contribution_bdt: monthlyAmountBdt * toNumber(payload.tenure_months, 12),
        expected_profit_bdt: Number((monthlyAmountBdt * 0.12).toFixed(2)),
        estimated_maturity_bdt: Number((monthlyAmountBdt * toNumber(payload.tenure_months, 12) * 1.12).toFixed(2)),
        opening_debit: monthlyAmountBdt,
        auto_pay: payload.auto_pay ?? true,
        start_date: nowIso().slice(0, 10),
        next_debit_at: nowIso(),
        maturity_at: nowIso(),
      },
    });
  }
  if (path === UI_ROUTES.savings.duePreview) {
    return ok({
      savings_plan: {},
      due: {
        is_due: true,
        amount_bdt: 1000,
        source_amount: 1000,
        source_currency: getActiveCurrency(),
        installment_number: 2,
        status: 'payment_due',
        status_text: 'Payment Due',
      },
    });
  }
  if (path === UI_ROUTES.savings.payDue) {
    return ok({
      savings_plan: { reference: String(payload.reference ?? `SAV${Date.now()}`), status: 'active', status_text: 'Active' },
      transaction: { reference: makeMockReference('S') },
      wallet: { new_balance: walletBalance() },
      payment_mode: 'due',
    });
  }
  if (path === UI_ROUTES.savings.store) return ok({ savings_plan: { reference: `SAV${Date.now()}`, account_number: `DPS-${Date.now()}`, status: 'active', status_text: 'Active' }, transaction: { reference: makeMockReference('S') }, wallet: { new_balance: walletBalance() } });
  if (path === UI_ROUTES.bankTransfer.store) {
    const amount = toNumber(payload.amount, 0);
    const fee = Math.max(0.75, amount * 0.0015);
    const totalDebit = Number((amount + fee).toFixed(2));
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    if (totalDebit > walletBalance()) fail('Insufficient balance.', 422);
    const nextBalance = setWalletBalance(walletBalance() - totalDebit);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount,
      fee: Number(fee.toFixed(2)),
      net_amount: totalDebit,
      type: 'bank_transfer',
      status: 'success',
      created_at: nowIso(),
      note: payload.note,
      counterparty: { type: 'BANK', name: payload.bank_name, account_number: payload.account_number },
    });
    return ok({
      transfer: {
        id: `bank-transfer-${Date.now()}`,
        reference: tx.reference,
        amount,
        fee: Number(fee.toFixed(2)),
        total_amount: totalDebit,
        currency: String(payload.currency ?? 'USD').toUpperCase(),
        status: 'success',
        status_text: 'Completed',
        bank_name: payload.bank_name,
        account_name: payload.account_name,
        account_number: payload.account_number,
        masked_account_number: `**** ${String(payload.account_number ?? '').slice(-4)}`,
        transfer_type_label: String(payload.transfer_type ?? 'standard'),
        created_at: tx.created_at,
        note: payload.note,
      },
      transaction: { reference: tx.reference, amount, fee: Number(fee.toFixed(2)), total_debit: totalDebit, currency: String(payload.currency ?? 'USD').toUpperCase(), status: 'SUCCESS', created_at: tx.created_at },
      wallet: { new_balance: nextBalance },
    });
  }
  if (path === UI_ROUTES.bankTransfer.account) return ok({ account: { id: `bank-account-${Date.now()}`, status: 'OPEN' } });
  if (path === UI_ROUTES.bankTransfer.beneficiaries) return ok({ beneficiary: { id: `beneficiary-${Date.now()}`, ...payload } });
  if (path === UI_ROUTES.remittance.beneficiaries) return ok({ beneficiary: { id: `remit-beneficiary-${Date.now()}`, ...payload } });
  if (path.startsWith('/remittance/beneficiaries/')) return ok({ beneficiary: { id: path.split('/').pop(), ...payload } });
  if (path === UI_ROUTES.microfinance.store) {
    const amount = Number(payload.amount ?? 0);
    const feeBdt = 15;
    const sourceCurrency = String(payload.currency ?? getActiveCurrency()).toUpperCase();
    const fxRate = sourceCurrency === 'BDT' ? 1 : 122.35;
    const sourceAmount = sourceCurrency === 'BDT' ? amount : Number((amount / fxRate).toFixed(2));
    const sourceFee = sourceCurrency === 'BDT' ? feeBdt : Number((feeBdt / fxRate).toFixed(2));
    const totalDebit = Number((sourceAmount + sourceFee).toFixed(2));
    const nextBalance = setWalletBalance(walletBalance() - totalDebit);
    const tx = pushTx({
      reference: makeMockReference('MF'),
      direction: 'debit',
      type: 'microfinance',
      amount: sourceAmount,
      fee: sourceFee,
      net_amount: totalDebit,
      currency: sourceCurrency,
      status: 'pending_review',
      created_at: nowIso(),
      note: payload.note ?? 'Microfinance payment submitted',
      metadata: {
        provider_name: payload.provider_name ?? 'BRAC Microfinance',
        provider_id: payload.provider_id ?? 'brac-mf',
        member_id: payload.member_id,
        member_name: payload.member_name,
        mobile_number: payload.mobile_number,
        branch_name: payload.branch_name,
        payment_type: payload.payment_type,
        source_currency: sourceCurrency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        source_total_debit: totalDebit,
        payout_currency: 'BDT',
        payout_amount: amount,
        recipient_gets: amount,
        fx_rate: fxRate,
        fx_label: `1 ${sourceCurrency} = ${fxRate.toFixed(4)} BDT`,
        settlement_eta: 'Processing within 45 minutes',
        last_status_code: 'pending_review',
        last_status_note: 'Awaiting member validation.',
        last_status_update_at: nowIso(),
        manual_status_schedule: {
          submitted_at: nowIso(),
          member_validation_at: nowIso(),
          branch_processing_at: nowIso(),
          completed_at: nowIso(),
        },
        timeline: [
          {
            code: 'submitted',
            label: 'Submitted',
            description: 'Your microfinance payment request was submitted successfully.',
            at: nowIso(),
            state: 'done',
          },
          {
            code: 'member_validation',
            label: 'Member Validation',
            description: 'NyZen is validating the member profile and repayment reference.',
            at: null,
            state: 'active',
          },
          {
            code: 'branch_processing',
            label: 'Branch Processing',
            description: 'The selected microfinance institution will process the request through its branch operations team.',
            at: null,
            state: 'todo',
          },
          {
            code: 'completed',
            label: 'Completed',
            description: 'The microfinance institution confirms the payment as settled.',
            at: null,
            state: 'todo',
          },
        ],
      },
    });
    return ok({
      micro_finance: {
        id: `micro-${Date.now()}`,
          status: 'PENDING_REVIEW',
          status_text: 'Pending Review',
        provider: payload.provider_name ?? 'BRAC Microfinance',
        member_id: payload.member_id,
        member_name: payload.member_name,
        payment_type: payload.payment_type,
        amount,
        wallet_debit_amount: totalDebit,
        wallet_debit_currency: sourceCurrency,
        charge: sourceFee,
      },
      transaction: tx,
      new_balance: nextBalance,
      preview: {
        settlement_eta: 'Processing within 45 minutes',
        fx_label: `1 ${sourceCurrency} = ${fxRate.toFixed(4)} BDT`,
      },
    });
  }
  if (path === UI_ROUTES.education.store) {
    const amount = Number(payload.amount ?? 0);
    const fee = 15;
    const totalDebit = amount + fee;
    const nextBalance = setWalletBalance(walletBalance() - totalDebit);
    const tx = pushTx({
      reference: makeMockReference('E'),
      type: 'education_fee',
      amount,
      fee,
      net_amount: totalDebit,
      total_debit: totalDebit,
      direction: 'debit',
      currency: String(payload.currency ?? 'USD').toUpperCase(),
      description: 'Education fee submitted',
      created_at: nowIso(),
      metadata: {
        institution: payload.institution_name,
        fee_type: payload.fee_type,
        student_id: payload.student_id,
      },
      status: 'PROCESSING',
    });

    return ok({
      education_fee: {
        education_fee_id: `education-${Date.now()}`,
        amount,
        wallet_debit_amount: totalDebit,
        wallet_debit_currency: String(payload.currency ?? 'USD').toUpperCase(),
        charge: fee,
        status: 'PROCESSING',
        status_text: 'Processing',
        institution: payload.institution_name,
        student_id: payload.student_id,
        fee_type: payload.fee_type,
        timeline: [],
      },
      transaction: { reference: tx.reference, trx: tx.reference, created_at: tx.created_at },
      new_balance: nextBalance,
    });
  }

  return ok({ ok: true });
};

const handleDelete = (path: string) => {
  if (path.startsWith('/bank-transfer/beneficiaries/')) return ok({ ok: true });
  if (path.startsWith('/remittance/beneficiaries/')) return ok({ ok: true });
  return ok({ ok: true });
};

export function handleDemoRequest(
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  params: Record<string, any>,
  body: Record<string, any>,
): ApiResponse<any> {
  const path = pathOnly(url);
  if (method === 'GET') return handleGet(path, params);
  if (method === 'DELETE') return handleDelete(path);
  return handlePost(path, body);
}
