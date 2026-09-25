import { type DemoResult, type DemoRoutes, ok, state, toNumber, walletBalance } from '../core';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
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

  return undefined;
}

export const statementsRoutes: DemoRoutes = { get };
