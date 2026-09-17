import type { Role } from '../secureStore';

export type ApiStatus = 'success' | 'error';

export type ApiResponse<T = unknown> = {
  remark: string;
  status: ApiStatus;
  message?: string[] | Record<string, string[]>;
  data?: T;
};

export type Paginated<T> = {
  data: T[];
  current_page?: number;
  last_page?: number;
  per_page?: number;
  total?: number;
  next_page_url?: string | null;
  prev_page_url?: string | null;
};

export type Country = {
  id: number | string;
  name: string;
  code: string;
  dial_code: string;
  mobile_number_digit?: number;
};

export type AuthUser = {
  id: number | string;
  firstname?: string;
  lastname?: string;
  username?: string;
  name?: string;
  email?: string;
  mobile?: string;
  image?: string;
  avatar?: string;
  image_url?: string;
  profile_image?: string;
  image_src?: string;
  profile_photo_path?: string;
  balance?: number | string;
  status?: number | string;
  kv?: number | string;
  sv?: number | string;
  ev?: number | string;
  two_factor_enabled?: boolean;
  profile_complete?: number | string;
  profile_complete_percent?: number | string;
  profile_completeness?: {
    percent?: number;
    profile_complete?: 0 | 1;
    missing?: string[];
    next_step?: string | null;
    full_access_unlocked?: boolean;
    steps?: Array<{
      key: string;
      label: string;
      done: boolean;
      score: number;
      maxScore: number;
    }>;
  };
  country_name?: string;
  country_code?: string;
  dial_code?: string;
  role?: Role;
};

export type AuthPayload = {
  country: number | string;
  mobile_number: string;
  pin?: string;
};

export type AuthData = {
  access_token: string;
  refresh_token?: string;
  token_type: string;
  expires_in?: number;
  user: AuthUser;
  registration_success?: {
    title?: string;
    subtitle?: string;
    kyc_required?: boolean;
    next_steps?: string[];
    account?: {
      email?: string;
      username?: string | null;
      country_code?: string | null;
      wallet_currency?: string | null;
      created_at?: string | null;
    };
  };
};

export type AuthResponse = ApiResponse<AuthData>;

export type DashboardData = {
  user: AuthUser;
  kyc_data?: any;
  banners?: Banner[];
  offers?: Offer[];
  home?: {
    wallet_card_title?: string;
    wallet_card_gradient_light?: string[];
    wallet_card_gradient_dark?: string[];
    quick_actions?: Array<{
      label?: string;
      icon?: string;
      screen?: string;
    }>;
    services?: Array<{
      label?: string;
      icon?: string;
      color?: string;
      screen?: string;
    }>;
    banners?: Banner[];
    offers?: Offer[];
    feature_tiles?: Array<{
      label?: string;
      icon?: string;
      color?: string;
      screen?: string;
    }>;
  };
};

export type Banner = {
  id: number | string;
  title?: string;
  heading?: string;
  sub_heading?: string;
  badge?: string;
  action?: string;
  color_start?: string;
  color_end?: string;
  colors?: string[];
  image?: string;
  image_url?: string;
  action_url?: string;
};

export type Offer = {
  id: number | string;
  title?: string;
  heading?: string;
  sub_heading?: string;
  description?: string;
  image?: string;
  image_url?: string;
  amount?: number | string;
  discount?: number | string;
  discount_text?: string;
  color?: string;
  merchant?: { name?: string };
};

export type NotificationItem = {
  id: number | string;
  title?: string;
  message?: string;
  details?: string;
  category?: string;
  type?: string;
  created_at?: string;
  created_at_diff?: string;
  read_at?: string;
  meta?: Record<string, any>;
};

export type TransactionItem = {
  id?: number | string;
  trx?: string;
  trx_type?: string;
  amount?: number | string;
  charge?: number | string;
  total_amount?: number | string;
  final_amount?: number | string;
  payable?: number | string;
  remark?: string;
  details?: string;
  note?: string;
  reference?: string;
  status?: string | number;
  status_text?: string;
  created_at?: string;
  created_at_diff?: string;
  other_data?: {
    title?: string;
    subtitle?: string;
    image_src?: string;
    note?: string;
    message?: string;
  };
};

export type HistoryItem = {
  id?: number | string;
  trx?: string;
  amount?: number | string;
  created_at?: string;
  status?: string | number;
  details?: string;
};

export type StatementSummary = {
  period?: 'monthly' | 'custom';
  period_key?: string;
  period_label?: string;
  period_start?: string;
  period_end?: string;
  display_currency?: string;
  opening_balance?: number | string;
  closing_balance?: number | string;
  current_balance?: number | string;
  starting_balance?: number | string;
  total_credit_amount?: number | string;
  total_debit_amount?: number | string;
  total_transaction_amount?: number | string;
  total_transaction_count?: number;
  net_change_amount?: number | string;
};

export type StatementEntry = {
  id?: number | string;
  reference?: string;
  title?: string;
  subtitle?: string;
  note?: string;
  created_at?: string;
  posted_at?: string;
  amount?: number | string;
  net_amount?: number | string;
  fee?: number | string;
  currency?: string;
  direction?: 'credit' | 'debit';
  type?: string;
  category?: string;
  status?: string;
  status_text?: string;
  icon?: string;
  detail_screen?: string;
  detail_reference?: string;
  provider_reference?: string;
  counterparty?: Record<string, any>;
  meta?: Record<string, any>;
};

export type StatementPeriod = {
  key: string;
  label: string;
  short_label?: string;
  month?: number;
  year?: number;
  period_start?: string;
  period_end?: string;
  total_transaction_count?: number;
  total_credit_amount?: number | string;
  total_debit_amount?: number | string;
  ready?: boolean;
};

export type StatementPreferences = {
  statement_email?: string | null;
  statement_auto_send?: boolean;
  statement_last_sent_period?: string | null;
  default_currency?: string;
};

export type StatementResponse = {
  summary?: StatementSummary;
  entries?: StatementEntry[];
  periods?: StatementPeriod[];
  delivery_preferences?: StatementPreferences;
  preferences?: StatementPreferences;
  applied?: Record<string, any>;
  pagination?: {
    current_page?: number;
    last_page?: number;
    per_page?: number;
    total?: number;
    has_more?: boolean;
  };
};
