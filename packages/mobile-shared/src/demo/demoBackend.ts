/**
 * Demo backend for UI/UX work without a server.
 *
 * Serves in-memory sample data for the API routes the screens call. It is only
 * reachable through demoFetch, which enables it in development builds when
 * EXPO_PUBLIC_DEMO_MODE=true. Release builds never route requests here.
 */
import type { ApiResponse } from '../lib/api/types';
import { ok, pathOnly } from './core';
import { authRoutes } from './handlers/auth';
import { qrRoutes } from './handlers/qr';
import { kycRoutes } from './handlers/kyc';
import { appRoutes } from './handlers/app';
import { supportRoutes } from './handlers/support';
import { walletRoutes } from './handlers/wallet';
import { profileRoutes } from './handlers/profile';
import { convertRoutes } from './handlers/convert';
import { addMoneyRoutes } from './handlers/addMoney';
import { paymentRoutes } from './handlers/payment';
import { billPayRoutes } from './handlers/billPay';
import { requestMoneyRoutes } from './handlers/requestMoney';
import { statementsRoutes } from './handlers/statements';
import { notificationsRoutes } from './handlers/notifications';
import { rewardsRoutes } from './handlers/rewards';
import { airtimeRoutes } from './handlers/airtime';
import { cardsRoutes } from './handlers/cards';
import { bankTransferRoutes } from './handlers/bankTransfer';
import { accountsRoutes } from './handlers/accounts';
import { mfsRoutes } from './handlers/mfs';
import { educationRoutes } from './handlers/education';

// Each area answers only its own paths, so the order here doesn't change the result.
const ROUTES = [
  authRoutes,
  qrRoutes,
  kycRoutes,
  appRoutes,
  supportRoutes,
  walletRoutes,
  profileRoutes,
  convertRoutes,
  addMoneyRoutes,
  paymentRoutes,
  billPayRoutes,
  requestMoneyRoutes,
  statementsRoutes,
  notificationsRoutes,
  rewardsRoutes,
  airtimeRoutes,
  cardsRoutes,
  bankTransferRoutes,
  accountsRoutes,
  mfsRoutes,
  educationRoutes,
];

export function handleDemoRequest(
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  params: Record<string, any>,
  body: Record<string, any>,
): ApiResponse<any> {
  const path = pathOnly(url);
  if (method === 'DELETE') return ok({ ok: true });
  for (const routes of ROUTES) {
    const response = method === 'GET' ? routes.get?.(path, params) : routes.post?.(path, body);
    if (response) return response;
  }
  // Anything the demo doesn't model still succeeds, so screens never dead-end.
  return ok(method === 'GET' ? {} : { ok: true });
}
