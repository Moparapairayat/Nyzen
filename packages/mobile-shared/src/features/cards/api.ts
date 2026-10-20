import { UI_ROUTES } from '../../lib/api/routes';
import { backendDelete, backendGet, backendPost } from '../../lib/api/transport';

/** What a card top-up costs on top of the amount: a fixed part plus a share of it. */
/** How many cards a customer may hold at once (the card partner's limit), and how many they hold. */
export type CardLimit = { max: number; active: number };

export type CardFundFee = { fixed: number; percent: number };

export type CardProfileAnswers = {
  occupation: string;
  employment_status: string;
  account_purpose: string;
  annual_income: number;
  monthly_volume: number;
  place_of_birth: string;
};

/** Where the card partner's one-off check stands: needs_answers, in_review, approved, rejected or failed. */
export type CardProfile = {
  state: 'needs_answers' | 'answered' | 'in_review' | 'approved' | 'rejected' | 'failed';
  answers: Partial<CardProfileAnswers> | null;
  message?: string | null;
};

/** Your place in line for the physical card. */
export type PhysicalCardWaitlist = {
  joined: boolean;
  position: number | null;
  city: string | null;
  joined_at: string | null;
  total: number;
};

export const cardsApi = {
  getPhysicalWaitlist() {
    return backendGet<PhysicalCardWaitlist>(UI_ROUTES.virtualCard.physicalWaitlist, { requiresAuth: true });
  },
  joinPhysicalWaitlist(city: string) {
    return backendPost<PhysicalCardWaitlist>(UI_ROUTES.virtualCard.physicalWaitlist, {
      requiresAuth: true,
      body: { city },
    });
  },
  leavePhysicalWaitlist() {
    return backendDelete<PhysicalCardWaitlist>(UI_ROUTES.virtualCard.physicalWaitlist, { requiresAuth: true });
  },
  getCardProfile() {
    return backendGet<CardProfile>(UI_ROUTES.virtualCard.profile, { requiresAuth: true });
  },
  saveCardProfile(answers: CardProfileAnswers) {
    return backendPost<CardProfile>(UI_ROUTES.virtualCard.profile, { requiresAuth: true, body: answers });
  },
  getVirtualCards(params?: { sync?: boolean; sync_transactions?: boolean }) {
    return backendGet<{ cards: any[]; available_networks?: string[]; fund_fee?: CardFundFee; card_limit?: CardLimit; issue_fee?: number; first_top_up?: number }>(
      UI_ROUTES.virtualCard.list,
      {
        requiresAuth: true,
        params,
      },
      (payload) => ({
        cards: Array.isArray(payload?.cards) ? payload.cards : [],
        available_networks: Array.isArray(payload?.available_networks) ? payload.available_networks : undefined,
        fund_fee:
          payload?.fund_fee && typeof payload.fund_fee === 'object'
            ? { fixed: Number(payload.fund_fee.fixed) || 0, percent: Number(payload.fund_fee.percent) || 0 }
            : undefined,
        // What a card costs to make, as the server charges it (set in the admin panel).
        issue_fee: Number.isFinite(Number(payload?.issue_fee)) ? Number(payload.issue_fee) : undefined,
        first_top_up: Number.isFinite(Number(payload?.first_top_up)) ? Number(payload.first_top_up) : undefined,
        card_limit:
          payload?.card_limit && typeof payload.card_limit === 'object'
            ? { max: Number(payload.card_limit.max) || 3, active: Number(payload.card_limit.active) || 0 }
            : undefined,
      }),
    );
  },
  getVirtualCardDetails(id: string | number, params?: { sync?: boolean; sync_transactions?: boolean }) {
    return backendGet<Record<string, any>>(
      UI_ROUTES.virtualCard.view(id),
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  getVirtualCardConfidential(id: string | number, payload: { pin: string }) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.confidential(id), {
      requiresAuth: true,
      body: payload,
    });
  },
  getVirtualCardTransactions(params?: {
    card_id?: string;
    page?: number;
    limit?: number;
    direction?: 'debit' | 'credit';
    status?: string;
    type?: string;
    search?: string;
    from?: string;
    to?: string;
    sort?: 'asc' | 'desc';
  }) {
    return backendGet<{ transactions: any; pagination?: any }>(
      UI_ROUTES.virtualCard.transaction,
      {
        requiresAuth: true,
        params,
      },
      (payload) => ({
        transactions: Array.isArray(payload?.transactions) ? payload.transactions : [],
        pagination: payload?.pagination && typeof payload.pagination === 'object' ? payload.pagination : undefined,
      }),
    );
  },
  exportVirtualCardTransactions(params?: {
    card_id?: string;
    direction?: 'debit' | 'credit';
    status?: string;
    type?: string;
    search?: string;
    from?: string;
    to?: string;
    sort?: 'asc' | 'desc';
    format?: 'csv' | 'json';
  }) {
    return backendGet<Record<string, any>>(
      UI_ROUTES.virtualCard.transactionExport,
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  getVirtualCardTransactionDetails(
    id: string | number,
    params?: {
      card_id?: string;
    },
  ) {
    return backendGet<Record<string, any>>(
      UI_ROUTES.virtualCard.transactionDetails(id),
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  createVirtualCard(payload: Record<string, any>, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.store, {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  addVirtualCardFund(id: string | number, payload: Record<string, any>, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.addFund(id), {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  withdrawVirtualCardFund(id: string | number, payload: Record<string, any>, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.withdraw(id), {
      requiresAuth: true,
      body: payload,
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
  refreshVirtualCard(id: string | number, payload?: { sync_transactions?: boolean }) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.refresh(id), {
      requiresAuth: true,
      body: payload ?? {},
    });
  },
  updateVirtualCardControls(
    id: string | number,
    payload: { freeze?: boolean; online_enabled?: boolean; atm_enabled?: boolean },
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.controls(id), {
      requiresAuth: true,
      body: payload,
    });
  },
  /** A card's own preferences: its name, design, spending caps and alerts. */
  updateVirtualCardSettings(
    id: string | number,
    payload: {
      card_name?: string;
      theme?: string;
      daily_limit?: number | null;
      monthly_limit?: number | null;
      spend_alerts?: boolean;
      decline_alerts?: boolean;
    },
  ) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.settings(id), {
      requiresAuth: true,
      body: payload,
    });
  },
  cancelVirtualCard(id: string | number, pin: string, idempotencyKey?: string) {
    return backendPost<Record<string, any>>(UI_ROUTES.virtualCard.cancel(id), {
      requiresAuth: true,
      body: { pin },
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : undefined,
    });
  },
};
