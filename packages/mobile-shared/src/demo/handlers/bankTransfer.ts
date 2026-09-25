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
import { DEMO_BANKS_BY_CODE, demoBankQuote, demoBankTransfers } from '../fixtures/transfers';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.bankTransfer.create) {
    return ok({
      banks: [
        {
          id: 'usd-community-bank',
          name: 'Community Bank',
          code: 'CMNB',
          country: 'United States',
          country_code: 'US',
          currency: 'USD',
          swift_code: 'CMNBUS33',
        },
        {
          id: 'usd-chase',
          name: 'Chase Bank',
          code: 'CHAS',
          country: 'United States',
          country_code: 'US',
          currency: 'USD',
          swift_code: 'CHASUS33',
        },
        {
          id: 'gbp-barclays',
          name: 'Barclays',
          code: 'BARC',
          country: 'United Kingdom',
          country_code: 'GB',
          currency: 'GBP',
          swift_code: 'BARCGB22',
        },
        {
          id: 'gbp-monzo',
          name: 'Monzo',
          code: 'MONZ',
          country: 'United Kingdom',
          country_code: 'GB',
          currency: 'GBP',
          swift_code: 'MONZGB2L',
        },
        {
          id: 'bdt-brac-bank',
          name: 'BRAC Bank',
          code: 'BRAC',
          country: 'Bangladesh',
          country_code: 'BD',
          currency: 'BDT',
          swift_code: 'BRAKBDDH',
        },
        {
          id: 'bdt-dutch-bangla-bank',
          name: 'Dutch-Bangla Bank',
          code: 'DBBL',
          country: 'Bangladesh',
          country_code: 'BD',
          currency: 'BDT',
          swift_code: 'DBBLBDDH',
        },
        {
          id: 'bdt-city-bank',
          name: 'The City Bank',
          code: 'CITY',
          country: 'Bangladesh',
          country_code: 'BD',
          currency: 'BDT',
          swift_code: 'CIBLBDDH',
        },
      ],
      channels: ['BANK'],
      beneficiaries: [],
      source: { wallet: { currency: 'USD', available_balance: walletBalance(), status: 'active' } },
      transfer_types: [
        {
          code: 'standard',
          label: 'Standard',
          description: 'Regular bank transfer.',
          settlement_eta: 'Same day',
          base_fee: 0.75,
          percent_fee: 0.0015,
          min_amount: 5,
          max_amount: 5000,
        },
        {
          code: 'priority',
          label: 'Priority',
          description: 'Faster payout for urgent transfers.',
          settlement_eta: 'Within 1 hour',
          base_fee: 1.25,
          percent_fee: 0.0025,
          min_amount: 5,
          max_amount: 10000,
        },
        {
          code: 'international',
          label: 'International',
          description: 'Cross-border payout with compliance review.',
          settlement_eta: '1-2 business days',
          base_fee: 6,
          percent_fee: 0.006,
          min_amount: 10,
          max_amount: 25000,
        },
      ],
    });
  }
  if (path === UI_ROUTES.bankTransfer.preview) {
    const quote = demoBankQuote(params);
    if (quote.total_debit > balanceOf(quote.currency)) fail(`Not enough in your ${quote.currency} balance.`, 422);
    return ok({
      quote,
      beneficiary: {
        account_name: params.account_name,
        account_number: params.account_number,
        masked_account_number: `•••• ${String(params.account_number ?? '').slice(-4)}`,
      },
      source: { wallet: { currency: quote.currency, available_balance: balanceOf(quote.currency) } },
      transfer_type: {
        code: String(params.rail ?? params.transfer_type ?? 'standard'),
        label: String(params.rail ?? 'Standard'),
      },
    });
  }
  if (path === UI_ROUTES.bankTransfer.lookup) {
    const value = String(params.value ?? '').toUpperCase();
    const known = DEMO_BANKS_BY_CODE[value];
    if (known) return ok({ bank: known });
    if (/^[A-Z]{2}\d{2}/.test(value))
      return ok({ bank: { name: `${value.slice(4, 8)} Bank`, branch: String(params.country ?? '') } });
    fail('Bank not found.', 404);
  }
  if (path === UI_ROUTES.bankTransfer.history) return ok({ histories: [], pagination: { total: 0 } });
  if (path.startsWith('/bank-transfer/details/')) {
    const reference = decodeURIComponent(path.split('/').pop() ?? '');
    return ok({ transfer: demoBankTransfers[reference] ?? {} });
  }
  if (path === UI_ROUTES.bankTransfer.beneficiaries) {
    return ok({
      beneficiaries: [
        {
          id: 'ben-1',
          nickname: 'Mum’s savings',
          bank_name: 'BRAC Bank',
          bank_code: 'BRAC',
          country_code: 'BD',
          currency: 'BDT',
          account_name: 'Rokeya Begum',
          account_number: '1501204567821',
          masked_account_number: '•••• 7821',
        },
        {
          id: 'ben-2',
          nickname: 'Studio rent',
          bank_name: 'Barclays',
          bank_code: 'BARC',
          country_code: 'GB',
          currency: 'GBP',
          account_name: 'Maple Studios Ltd',
          account_number: '41762093',
          masked_account_number: '•••• 2093',
          routing_number: '20-00-00',
        },
      ],
      pagination: { total: 2 },
    });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.bankTransfer.store) {
    const quote = demoBankQuote(payload);
    if (quote.recipient_gets <= 0) fail('Amount must be greater than zero.', 422);
    if (quote.total_debit > balanceOf(quote.currency)) fail('Insufficient balance.', 422);
    const nextBalance = setBalanceOf(quote.currency, balanceOf(quote.currency) - quote.total_debit);
    const rail = String(payload.rail ?? payload.transfer_type ?? 'standard');
    const tx = pushTx({
      reference: makeMockReference('B'),
      direction: 'debit',
      amount: quote.send_amount,
      fee: quote.fee,
      net_amount: quote.total_debit,
      currency: quote.currency,
      type: 'bank_transfer',
      status: 'pending',
      created_at: nowIso(),
      note: payload.note,
      counterparty: {
        type: 'BANK',
        name: payload.account_name ?? payload.bank_name,
        account_number: payload.account_number,
      },
    });
    // History opens the transfer tracker for this row.
    Object.assign(tx, { detail_screen: 'BankTransferTransactionDetailsScreen' });
    const transfer = {
      id: `bank-transfer-${Date.now()}`,
      reference: tx.reference,
      amount: quote.recipient_gets,
      recipient_gets: quote.recipient_gets,
      payout_currency: quote.payout_currency,
      source_currency: quote.currency,
      source_total_debit: quote.total_debit,
      fee: quote.fee,
      fx_label: quote.fx_label,
      status: 'pending',
      status_text: 'In review',
      can_cancel: true,
      country_code: payload.country_code,
      bank_name: payload.bank_name,
      account_name: payload.account_name,
      account_number: payload.account_number,
      masked_account_number: `•••• ${String(payload.account_number ?? '').slice(-4)}`,
      transfer_type_label: rail.replace(/_/g, ' ').toUpperCase(),
      uetr:
        rail === 'swift'
          ? `${Math.random().toString(16).slice(2, 10)}-4e1a-4b7c-9d2f-${Math.random().toString(16).slice(2, 14)}`
          : undefined,
      estimated_arrival: rail === 'swift' ? 'in 2–4 working days' : 'today',
      created_at: tx.created_at,
      note: payload.note,
      timeline: [
        { label: 'Sent from NyZen', description: 'Your balance was charged.', state: 'done', at: tx.created_at },
        { label: 'Being checked', description: 'Every bank transfer is checked before release.', state: 'active' },
        { label: `With ${payload.bank_name || 'their bank'}`, description: '', state: 'todo' },
        { label: 'Arrived', description: '', state: 'todo' },
      ],
    };
    demoBankTransfers[tx.reference] = transfer;
    return ok({
      transfer,
      transaction: {
        reference: tx.reference,
        amount: quote.send_amount,
        fee: quote.fee,
        total_debit: quote.total_debit,
        currency: quote.currency,
        status: 'PENDING',
        created_at: tx.created_at,
      },
      wallet: { new_balance: nextBalance },
    });
  }
  if (path === UI_ROUTES.bankTransfer.verifyName) {
    const name = String(payload.account_name ?? '').trim();
    // Demo: a name with a middle initial reads as a close match; "wrong" never matches.
    if (/wrong/i.test(name)) return ok({ result: 'no_match' });
    if (/\b[A-Z]\.\s/i.test(name)) return ok({ result: 'close', name: name.replace(/\b([A-Z])\.\s/i, '') });
    return ok({ result: 'match', name });
  }
  if (/^\/bank-transfer\/[^/]+\/cancel$/.test(path)) {
    const reference = decodeURIComponent(path.split('/')[2] ?? '');
    const transfer = demoBankTransfers[reference];
    if (!transfer || !transfer.can_cancel) fail('This transfer can no longer be cancelled.', 422);
    setBalanceOf(
      transfer.source_currency,
      balanceOf(transfer.source_currency) + Number(transfer.source_total_debit ?? 0),
    );
    Object.assign(transfer, { status: 'cancelled', status_text: 'Cancelled', can_cancel: false, timeline: [] });
    return ok({ transfer });
  }
  if (path === UI_ROUTES.bankTransfer.beneficiaries)
    return ok({ beneficiary: { id: `beneficiary-${Date.now()}`, ...payload } });
  return undefined;
}

export const bankTransferRoutes: DemoRoutes = { get, post };
