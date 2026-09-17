import { Platform } from 'react-native';
import { UI_ROUTES } from './routes';
import type { ApiResponse, AuthData, AuthUser } from './types';
import { getActiveCurrency } from '../currencyStore';

type RequestConfig = {
  params?: Record<string, any>;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  onUploadProgress?: (event: { loaded: number; total?: number }) => void;
};

type ClientResponse<T> = Promise<{ data: T }>;

type Client = {
  get<T = any>(url: string, config?: RequestConfig): ClientResponse<T>;
  post<T = any>(url: string, payload?: any, config?: RequestConfig): ClientResponse<T>;
  delete<T = any>(url: string): ClientResponse<T>;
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
  firstname: 'Demo',
  lastname: 'User',
  username: 'nyzen_demo',
  name: 'Demo User',
  email: 'demo@nyzen.app',
  mobile: '01700000000',
  country_name: 'Bangladesh',
  country_code: 'BD',
  dial_code: '+880',
  balance: 12000,
  kv: 0,
  sv: 1,
  ev: 1,
  role: 'user',
  profile_complete_percent: 72,
  profile_completeness: {
    percent: 72,
    profile_complete: 0,
    next_step: 'complete_kyc',
    missing: ['transaction_pin', 'kyc'],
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
      amount: 2500,
      fee: 0,
      net_amount: 2500,
      type: 'add_money',
      status: 'success',
      created_at: nowIso(),
      note: 'Wallet top up',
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
      created_at: nowIso(),
      note: 'Sent money',
      counterparty: { type: 'USER', name: 'Alex', username: 'alex', mobile: '01711112222' },
    },
  ],
  addMoneyIntents: {},
  nextIntent: 1,
};

let unauthorizedHandler: (() => void) | null = null;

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

const buildWalletSummary = () => {
  const balance = walletBalance();
  return {
    wallet: {
      available_balance: balance,
      current_balance: balance,
      ledger_balance: balance,
      currency: 'USD',
    },
  };
};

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
    });
  }
  if (!rows.length) {
    rows.push({ username: 'alex', mobile: '01711112222', display_name: 'Alex' });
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
    type: 'USER',
  };
};

const findTransaction = (reference: string) => state.transactions.find((item) => item.reference === reference);

// Production builds must never silently fall back to the local mock API layer.
const useBackendApi = true;

const resolveBackendBaseUrl = () => {
  const envBase =
    String(process.env.EXPO_PUBLIC_API_BASE_URL ?? process.env.EXPO_PUBLIC_API_URL ?? '').trim();
  if (envBase) return envBase.replace(/\/+$/, '');

  const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
  return `http://${host}:8000/api/v1`;
};

const backendBaseUrl = resolveBackendBaseUrl();
const backendRequestTimeoutMs = Math.max(
  3_000,
  Number(process.env.EXPO_PUBLIC_API_TIMEOUT_MS ?? 15_000) || 15_000,
);

const backendFail = (message: string, statusCode: number, payload?: any): never => {
  const error = new Error(message) as Error & { response?: any };
  error.response = {
    status: statusCode,
    data:
      payload ??
      {
        status: 'error',
        remark: 'error',
        message: [message],
      },
  };
  throw error;
};

const mapBackendErrorMessage = (payload: any, statusCode: number) => {
  const message =
    (typeof payload?.message === 'string' && payload.message.trim()) ||
    (Array.isArray(payload?.message) && typeof payload.message[0] === 'string'
      ? payload.message[0]
      : '') ||
    (payload?.errors && typeof payload.errors === 'object'
      ? String(Object.values(payload.errors).flat()[0] ?? '').trim()
      : '');

  return message || `Request failed (${statusCode})`;
};

const normalizeHeaders = (headers?: Record<string, string>) => {
  const mapped: Record<string, string> = {};
  for (const [key, value] of Object.entries(headers ?? {})) {
    if (typeof value !== 'string') continue;
    mapped[key] = value;
  }
  return mapped;
};

const backendRequest = async (
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  payload?: any,
  config?: RequestConfig,
): Promise<ApiResponse<any>> => {
  const path = pathOnly(url);
  const endpoint = `${backendBaseUrl}${path.startsWith('/') ? path : `/${path}`}${
    method === 'GET' ? serializeQuery(config?.params) : ''
  }`;
  const headers = normalizeHeaders(config?.headers);
  if (!headers.Accept) {
    headers.Accept = 'application/json';
  }

  const token = String((globalThis as any)?.__nyzen_session?.token ?? '').trim();
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  let body: BodyInit | undefined;
  if (method !== 'GET' && method !== 'DELETE') {
    const isFormData = typeof FormData !== 'undefined' && payload instanceof FormData;
    if (isFormData) {
      body = payload as FormData;
      delete headers['Content-Type'];
      delete headers['content-type'];
    } else {
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
      body = JSON.stringify(
        payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {},
      );
    }
  }

  const timeoutController =
    !config?.signal && typeof AbortController !== 'undefined' ? new AbortController() : null;
  const requestSignal = config?.signal ?? timeoutController?.signal;
  const timeoutId =
    timeoutController
      ? setTimeout(() => timeoutController.abort(), backendRequestTimeoutMs)
      : null;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method,
      headers,
      body,
      signal: requestSignal,
    });
  } catch (error: any) {
    const isAbortError = String(error?.name ?? '').toLowerCase() === 'aborterror';
    const isNetworkError = /network request failed/i.test(String(error?.message ?? ''));

    if (isAbortError && timeoutController) {
      backendFail(
        'Request timed out. Please check your internet and try again.',
        408,
        { status: 'error', remark: 'timeout', message: ['Request timed out.'] },
      );
    }

    if (isNetworkError) {
      backendFail(
        'Network request failed. Please check your internet and try again.',
        503,
        { status: 'error', remark: 'network', message: ['Network request failed.'] },
      );
    }

    throw error;
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }

  const raw = await response.text();
  let parsed: any = {};
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = { message: raw };
    }
  }

  if (!response.ok) {
    if (response.status === 401 && unauthorizedHandler) {
      unauthorizedHandler();
    }
    backendFail(mapBackendErrorMessage(parsed, response.status), response.status, parsed);
  }

  if (config?.onUploadProgress) {
    config.onUploadProgress({ loaded: 1, total: 1 });
  }

  return ok(parsed);
};

const handleGet = (path: string, params: Record<string, any>) => {
  if (path === UI_ROUTES.v2Auth.me) return ok({ user: clone(state.user) });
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
      banners: [{ id: 'banner-1', title: 'Send money instantly', sub_heading: 'Fast and easy.' }],
      offers: [{ id: 'offer-1', title: 'Cafe House', discount: 10, merchant: { name: 'Cafe House' } }],
    });
  }

  if (path === UI_ROUTES.user.userInfo) return ok({ user: clone(state.user) });
  if (path === UI_ROUTES.user.walletSummary) return ok(buildWalletSummary());
  if (path === UI_ROUTES.user.walletRecipientRecent) return ok({ recipients: recipientsFromTransactions() });
  if (path === UI_ROUTES.user.walletRecipientResolve) return ok({ recipient: resolveRecipient(params.identifier), fee: 0 });
  if (path === UI_ROUTES.user.walletTransferPreview) {
    const amount = toNumber(params.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const recipient = resolveRecipient(params.recipient);
    const fee = 0;
    const totalDebit = Number((amount + fee).toFixed(2));
    const availableBalance = walletBalance();
    if (totalDebit > availableBalance) fail('Insufficient balance.', 422);
    return ok({
      recipient,
      quote: {
        currency: 'USD',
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
    const rows = type
      ? state.transactions.filter((item) => String(item.type).toUpperCase() === type)
      : state.transactions;
    const start = (page - 1) * limit;
    return ok({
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
        {
          method_code: 'CARD_GATEWAY',
          currency: 'USD',
          method: { name: 'Card Gateway' },
          provider: 'Demo',
          estimated_settlement: 'Instant',
          min_amount: 5,
          max_amount: 2500,
          fee_percent: 0,
          fee_fixed: 0,
        },
      ],
      wallet: buildWalletSummary().wallet,
      image_path: '',
    });
  }
  if (path === UI_ROUTES.user.walletAddMoneyHistory) return ok({ histories: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.user.walletCashOutHistory) return ok({ histories: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.user.walletPaymentHistory) return ok({ make_payments: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.user.walletBillPayCreate) {
    return ok({
      categories: [
        { id: 'electricity', name: 'Electricity', icon: 'flash-outline', color: '#F97316' },
        { id: 'gas', name: 'Gas', icon: 'flame-outline', color: '#EF4444' },
        { id: 'water', name: 'Water', icon: 'water-outline', color: '#0EA5E9' },
        { id: 'internet', name: 'Internet', icon: 'wifi-outline', color: '#6366F1' },
        { id: 'tv', name: 'TV', icon: 'tv-outline', color: '#22C55E' },
      ],
      billers: {
        electricity: [
          { id: 'dpdc', name: 'DPDC', account_label: 'Consumer Number', account_placeholder: 'Enter DPDC consumer number', min_amount: 100, max_amount: 50000, fee_bdt: 10, settlement_eta: 'Processing within 30 minutes', supports_billing_month: true },
          { id: 'desco', name: 'DESCO', account_label: 'Customer Number', account_placeholder: 'Enter DESCO customer number', min_amount: 100, max_amount: 50000, fee_bdt: 10, settlement_eta: 'Processing within 30 minutes', supports_billing_month: true },
        ],
        gas: [
          { id: 'titas', name: 'Titas Gas', account_label: 'Customer Code', account_placeholder: 'Enter Titas customer code', min_amount: 100, max_amount: 30000, fee_bdt: 10, settlement_eta: 'Processing within 30 minutes', supports_billing_month: true, supports_customer_name: true },
        ],
        water: [
          { id: 'dhaka_wasa', name: 'Dhaka WASA', account_label: 'Customer Number', account_placeholder: 'Enter Dhaka WASA customer number', min_amount: 50, max_amount: 20000, fee_bdt: 8, settlement_eta: 'Processing within 45 minutes', supports_billing_month: true, supports_customer_name: true },
        ],
        internet: [
          { id: 'link3', name: 'Link3', account_label: 'Customer ID', account_placeholder: 'Enter Link3 customer ID', min_amount: 200, max_amount: 15000, fee_bdt: 15, settlement_eta: 'Processing within 20 minutes', supports_customer_name: true },
          { id: 'amber_it', name: 'Amber IT', account_label: 'Customer ID', account_placeholder: 'Enter Amber IT customer ID', min_amount: 200, max_amount: 15000, fee_bdt: 15, settlement_eta: 'Processing within 20 minutes', supports_customer_name: true },
        ],
        tv: [
          { id: 'akash_dth', name: 'Akash DTH', account_label: 'Subscriber ID', account_placeholder: 'Enter Akash subscriber ID', min_amount: 200, max_amount: 15000, fee_bdt: 12, settlement_eta: 'Processing within 20 minutes' },
        ],
      },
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

  if (path === UI_ROUTES.benefits.offers) return ok({ offers: [] });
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
          color: '#6A38C2',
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
        color: '#6A38C2',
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
      countries: [
        { iso_name: 'BD', name: 'Bangladesh', calling_codes: ['880'], currency_code: 'BDT' },
        { iso_name: 'US', name: 'United States', calling_codes: ['1'], currency_code: 'USD' },
      ],
    });
  }
  if (path.startsWith('/airtime/operators-by-country/')) {
    return ok({
      operators: [
        { id: 1, name: 'Grameenphone', suggested_amounts: [20, 50, 100, 200], fixed_amounts: [20, 50, 100, 200] },
        { id: 2, name: 'Robi', suggested_amounts: [50, 100, 200, 500], fixed_amounts: [50, 100, 200, 500] },
      ],
    });
  }
  if (path === UI_ROUTES.airtime.detectOperator) {
    const phoneNumber = String(params?.phone_number ?? '').replace(/\D/g, '');

    if (phoneNumber.startsWith('017') || phoneNumber.startsWith('013')) {
      return ok({
        matched: true,
        operator: {
          id: 1,
          name: 'Grameenphone',
          suggested_amounts: [20, 50, 100, 200],
          fixed_amounts: [20, 50, 100, 200],
        },
      });
    }

    if (phoneNumber.startsWith('018') || phoneNumber.startsWith('016')) {
      return ok({
        matched: true,
        operator: {
          id: 2,
          name: 'Robi',
          suggested_amounts: [50, 100, 200, 500],
          fixed_amounts: [50, 100, 200, 500],
        },
      });
    }

    return ok({
      matched: false,
      operator: null,
      message: 'Operator could not be detected for this number. Select it manually.',
    });
  }
  if (path.startsWith('/airtime/verify-receipt')) return ok(simpleReceipt(`AIRTIME-${Date.now()}`));
  if (path === UI_ROUTES.airtime.history) return ok({ histories: [] });

  if (path === UI_ROUTES.tickets.list) return ok({ tickets: [], pagination: { total: 0 } });
  if (path.startsWith('/ticket/view/')) return ok({ ticket: { id: path.split('/').pop(), status: 'OPEN' }, replies: [] });
  if (path === UI_ROUTES.virtualCard.list) return ok({ cards: [] });
  if (path === UI_ROUTES.virtualCard.transaction) return ok({ transactions: [], pagination: { total: 0 } });
  if (path === UI_ROUTES.virtualCard.transactionExport) return ok({ url: 'nyzen-ui://export.csv' });
  if (path.startsWith('/virtual-card/transaction/')) return ok({ transaction: {} });
  if (path.startsWith('/virtual-card/view/')) return ok({ card: {} });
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
    if (unauthorizedHandler) unauthorizedHandler();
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
  if (path === UI_ROUTES.user.walletTransfer) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    if (amount > walletBalance()) fail('Insufficient balance.', 422);
    const recipient = resolveRecipient(payload.recipient);
    const nextBalance = setWalletBalance(walletBalance() - amount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount,
      fee: 0,
      net_amount: amount,
      type: 'transfer',
      status: 'success',
      created_at: nowIso(),
      note: payload.note,
      counterparty: {
        type: 'USER',
        username: recipient.username,
        mobile: recipient.mobile,
        name: recipient.display_name,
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
  if (path === UI_ROUTES.user.walletCashOutRequest) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    if (amount > walletBalance()) fail('Insufficient balance.', 422);
    const fee = 2;
    const netAmount = amount + fee;
    const nextBalance = setWalletBalance(walletBalance() - netAmount);
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount,
      fee,
      net_amount: netAmount,
      type: 'cash_out',
      status: 'success',
      created_at: nowIso(),
      note: payload.note,
      counterparty: { type: payload.destination_type ?? 'AGENT', name: payload.destination_name ?? payload.destination_identifier, mobile: payload.destination_identifier },
    });
    return ok({
      wallet: {
        cash_out: {
          request_id: `cashout-${Date.now()}`,
          amount,
          fee,
          net_amount: netAmount,
          status: 'COMPLETED',
          created_at: tx.created_at,
        },
        transaction: tx,
        new_balance: nextBalance,
      },
      receipt: simpleReceipt(tx.reference).receipt,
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
        color: '#6A38C2',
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
    return ok({
      wallet: {
        bill_payment: {
          bill_payment_id: `airtime-${Date.now()}`,
          amount,
          fee: 0,
          net_amount: amount,
          status: 'COMPLETED',
          created_at: tx.created_at,
          account_number: payload.phone_number,
        },
        transaction: tx,
        new_balance: nextBalance,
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
  if (path === UI_ROUTES.virtualCard.store) return ok({ card: { id: `card-${Date.now()}`, status: 'ACTIVE' } });
  if (path.startsWith('/virtual-card/add/fund/')) return ok({ ok: true, status: 'FUNDED' });
  if (path.startsWith('/virtual-card/controls/')) return ok({ ok: true, controls: payload });
  if (path.startsWith('/virtual-card/cancel/')) return ok({ ok: true, status: 'CANCELLED' });
  if (path.startsWith('/virtual-card/confidential/')) return ok({ pan: '411111******1111', cvv: '***', expiry: '12/30' });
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

const createClient = (): Client => ({
  async get<T = any>(url: string, config?: RequestConfig) {
    if (useBackendApi) {
      return { data: (await backendRequest('GET', url, undefined, config)) as unknown as T };
    }
    return { data: handleGet(pathOnly(url), config?.params ?? {}) as unknown as T };
  },
  async post<T = any>(url: string, payload?: any, config?: RequestConfig) {
    if (useBackendApi) {
      return { data: (await backendRequest('POST', url, payload, config)) as unknown as T };
    }
    const body = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
    return { data: handlePost(pathOnly(url), body, config) as unknown as T };
  },
  async delete<T = any>(url: string) {
    if (useBackendApi) {
      return { data: (await backendRequest('DELETE', url)) as unknown as T };
    }
    return { data: handleDelete(pathOnly(url)) as unknown as T };
  },
});

export const api = createClient();
export const apiV2 = createClient();

export const setUnauthorizedHandler = (handler?: (() => void) | null) => {
  unauthorizedHandler = handler ?? null;
};

export const resetFrontendApiState = () => {
  state = {
    ...state,
    user: { ...initialUser },
  };
};
