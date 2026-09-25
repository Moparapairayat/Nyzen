import {
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  balanceOf,
  clone,
  fail,
  nowIso,
  ok,
  setBalanceOf,
  state,
  toNumber,
} from '../core';
import { DEMO_CARDS, DEMO_CARD_ACTIVITY } from '../fixtures/cards';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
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
    return ok({
      transaction: row
        ? { ...clone(row), transaction_id: row.id, card_name: card?.name, status: row.status ?? 'completed' }
        : {},
    });
  }
  if (path.startsWith('/virtual-card/view/')) {
    const id = decodeURIComponent(path.split('/').pop() ?? '');
    return ok({ card: clone(DEMO_CARDS.find((card) => card.card_id === id || card.id === id) ?? {}) });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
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
      brand: String(payload.network ?? 'visa')
        .toLowerCase()
        .includes('master')
        ? 'mastercard'
        : 'visa',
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
    return ok({
      card: { card_number: `${prefix} ${last4}`, cvv: '274', valid_thru: String(card?.valid_thru ?? '12/30') },
    });
  }
  return undefined;
}

export const cardsRoutes: DemoRoutes = { get, post };
