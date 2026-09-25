import {
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  balanceOf,
  fail,
  makeMockReference,
  nowIso,
  ok,
  pushTx,
  setBalanceOf,
  walletBalance,
} from '../core';
import { demoMfsQuote, demoMfsTransfers } from '../fixtures/transfers';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.mfs.create) {
    const provider = (id: string, name: string, color: string, fee: number) => ({
      id,
      code: id.toUpperCase(),
      name,
      location: 'Bangladesh',
      color,
      icon: 'phone-portrait-outline',
      currency: 'BDT',
      field_hint: `The 11-digit number registered with ${name}.`,
      wallet_types: ['Personal'],
      service_types: [
        { label: 'Send', fee_bdt: fee, min_amount: 50, max_amount: 25000, eta: 'Usually arrives within 10 minutes' },
      ],
      quick_amounts: [500, 1000, 2000, 5000],
    });
    return ok({
      providers: [
        provider('bkash', 'bKash', '#E2136E', 7),
        provider('nagad', 'Nagad', '#F6921E', 5),
        provider('rocket', 'Rocket', '#8C3494', 6),
        provider('upay', 'Upay', '#1B4F9C', 5),
      ],
      purposes: ['Personal', 'Family support', 'Business payment'],
      recent_recipients: [
        {
          reference: 'MFS-DEMO-1',
          provider_id: 'bkash',
          provider_name: 'bKash',
          account_number: '01712345678',
          masked_account_number: '01712•••678',
          recipient_name: 'Noah Rahman',
          purpose: 'Family support',
          payout_amount: 2000,
          payout_currency: 'BDT',
        },
        {
          reference: 'MFS-DEMO-2',
          provider_id: 'nagad',
          provider_name: 'Nagad',
          account_number: '01898765432',
          masked_account_number: '01898•••432',
          recipient_name: 'Mia Hossain',
          purpose: 'Personal',
          payout_amount: 1000,
          payout_currency: 'BDT',
        },
      ],
      source: { wallet: { available_balance: walletBalance(), currency: 'USD' } },
      active_currency: 'USD',
    });
  }
  if (path === UI_ROUTES.mfs.preview) {
    const quote = demoMfsQuote(params);
    if (quote.total_debit > balanceOf(quote.source_currency))
      fail(`Not enough in your ${quote.source_currency} balance.`, 422);
    return ok({ recipient: { account_number: params.account_number, recipient_name: params.recipient_name }, quote });
  }
  if (path === UI_ROUTES.mfs.history) return ok({ mfs_transfers: [] });
  if (path.startsWith('/mfs/details/')) {
    const reference = decodeURIComponent(path.split('/').pop() ?? '');
    return ok({ mfs: demoMfsTransfers[reference] ?? {} });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.mfs.store) {
    const quote = demoMfsQuote(payload);
    if (quote.total_debit > balanceOf(quote.source_currency)) fail('Insufficient balance.', 422);
    const nextBalance = setBalanceOf(quote.source_currency, balanceOf(quote.source_currency) - quote.total_debit);
    const tx = pushTx({
      reference: makeMockReference('M'),
      type: 'mfs',
      amount: quote.send_amount,
      fee: quote.source_fee,
      net_amount: quote.total_debit,
      total_debit: quote.total_debit,
      direction: 'debit',
      currency: quote.source_currency,
      description: `Sent to ${payload.provider_name ?? 'mobile wallet'}`,
      created_at: nowIso(),
      metadata: {
        provider: payload.provider_name,
        account_number: payload.account_number,
        recipient_name: payload.recipient_name,
      },
      status: 'PROCESSING',
    });
    Object.assign(tx, { detail_screen: 'MfsTrackScreen' });
    const mfs = {
      mfs_id: `mfs-${Date.now()}`,
      reference: tx.reference,
      provider_id: payload.provider_id,
      provider_name: payload.provider_name,
      country: payload.country,
      account_number: payload.account_number,
      recipient_name: payload.recipient_name,
      purpose: payload.purpose,
      amount: quote.recipient_gets,
      payout_currency: quote.payout_currency,
      wallet_debit_amount: quote.total_debit,
      wallet_debit_currency: quote.source_currency,
      charge: quote.source_fee,
      status: 'PROCESSING',
      status_text: 'Processing',
      can_cancel: true,
      created_at: tx.created_at,
      timeline: [
        { label: 'Sent from NyZen', description: 'Your balance was charged.', state: 'done', at: tx.created_at },
        { label: 'Checked', description: 'We check it before it’s released.', state: 'active' },
        { label: `With ${payload.provider_name ?? 'the wallet'}`, description: '', state: 'todo' },
        { label: 'Arrived', description: '', state: 'todo' },
      ],
    };
    demoMfsTransfers[tx.reference] = mfs;
    return ok({
      mfs,
      transaction: { reference: tx.reference, trx: tx.reference, created_at: tx.created_at },
      new_balance: nextBalance,
    });
  }
  if (path === UI_ROUTES.mfs.verifyAccount) {
    const number = String(payload.account_number ?? '');
    // Demo: numbers ending 0000 have no wallet; the rest are registered to a sample name.
    if (/0000$/.test(number)) return ok({ status: 'not_found' });
    const names = ['NOAH RAHMAN', 'MIA HOSSAIN', 'AYESHA KHAN', 'RAHIM UDDIN'];
    return ok({ status: 'found', name: names[number.length % names.length] });
  }
  if (/^\/mfs\/[^/]+\/cancel$/.test(path)) {
    const reference = decodeURIComponent(path.split('/')[2] ?? '');
    const mfs = demoMfsTransfers[reference];
    if (!mfs || !mfs.can_cancel) fail('This transfer can no longer be cancelled.', 422);
    setBalanceOf(
      mfs.wallet_debit_currency,
      balanceOf(mfs.wallet_debit_currency) + Number(mfs.wallet_debit_amount ?? 0),
    );
    Object.assign(mfs, { status: 'CANCELLED', status_text: 'Cancelled', can_cancel: false, timeline: [] });
    return ok({ mfs });
  }
  return undefined;
}

export const mfsRoutes: DemoRoutes = { get, post };
