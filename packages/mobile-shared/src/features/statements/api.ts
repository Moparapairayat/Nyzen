import { UI_ROUTES } from '../../lib/api/routes';
import { backendGet, backendPost } from '../../lib/api/transport';
import type { StatementPreferences, StatementResponse } from '../../lib/api/types';

export const statementsApi = {
  getStatements(params: {
    period?: 'monthly' | 'custom';
    month?: number;
    year?: number;
    from?: string;
    to?: string;
    direction?: 'all' | 'credit' | 'debit';
    category?: 'all' | 'wallet' | 'payments' | 'banking' | 'growth';
    status?: 'all' | 'pending' | 'completed' | 'failed';
    search?: string;
    order?: 'latest' | 'oldest';
    display_currency?: string;
    page?: number;
    limit?: number;
  }) {
    return backendGet<StatementResponse>(
      UI_ROUTES.user.statements,
      {
        requiresAuth: true,
        params,
      },
      (payload) => (payload && typeof payload === 'object' ? payload : {}),
    );
  },
  getStatementPreferences() {
    return backendGet<{ preferences?: StatementPreferences }>(
      UI_ROUTES.user.statementPreferences,
      {
        requiresAuth: true,
      },
      (payload) => ({
        preferences: payload?.preferences && typeof payload.preferences === 'object' ? payload.preferences : {},
      }),
    );
  },
  updateStatementPreferences(payload: { statement_email?: string; statement_auto_send?: boolean }) {
    return backendPost<{ preferences?: StatementPreferences }>(
      UI_ROUTES.user.statementPreferences,
      {
        requiresAuth: true,
        body: payload,
      },
      (response) => ({
        preferences: response?.preferences && typeof response.preferences === 'object' ? response.preferences : {},
      }),
    );
  },
  /** The server's number, seal and figures for a period, so the PDF can be verified. */
  issueStatement(payload: {
    period?: 'monthly' | 'custom';
    month?: number;
    year?: number;
    from?: string;
    to?: string;
    display_currency?: string;
  }) {
    return backendPost<Record<string, any>>(
      UI_ROUTES.user.statementIssue,
      { requiresAuth: true, body: payload },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
  emailStatement(payload: {
    email?: string;
    period?: 'monthly' | 'custom';
    month?: number;
    year?: number;
    from?: string;
    to?: string;
    direction?: 'all' | 'credit' | 'debit';
    category?: 'all' | 'wallet' | 'payments' | 'banking' | 'growth';
    status?: 'all' | 'pending' | 'completed' | 'failed';
    search?: string;
    order?: 'latest' | 'oldest';
    display_currency?: string;
  }) {
    return backendPost<Record<string, any>>(
      UI_ROUTES.user.statementEmail,
      {
        requiresAuth: true,
        body: payload,
      },
      (response) => (response && typeof response === 'object' ? response : {}),
    );
  },
};
