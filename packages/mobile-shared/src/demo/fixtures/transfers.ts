import { DEMO_RATES, balanceOf, toNumber } from '../core';

// Bank transfers abroad: payout rates against USD, and the transfers made in this session.
export const DEMO_PAYOUT_RATES: Record<string, number> = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  BDT: 121.6,
  INR: 83.4,
  AED: 3.67,
  PKR: 278.5,
  CAD: 1.36,
  AUD: 1.52,
  NPR: 133.4,
  PHP: 56.2,
  IDR: 15650,
  KES: 129.5,
  TZS: 2600,
  GHS: 15.1,
  UGX: 3720,
  XOF: 603,
};

export const demoMfsTransfers: Record<string, Record<string, any>> = {};

export const demoBankTransfers: Record<string, Record<string, any>> = {};

export const DEMO_BANKS_BY_CODE: Record<string, { name: string; branch?: string }> = {
  '200000': { name: 'Barclays', branch: 'London' },
  '040004': { name: 'Monzo', branch: 'London' },
  '021000021': { name: 'JPMorgan Chase', branch: 'New York' },
  '026009593': { name: 'Bank of America', branch: 'New York' },
  HDFC0001234: { name: 'HDFC Bank', branch: 'Mumbai' },
  '060271409': { name: 'BRAC Bank', branch: 'Gulshan' },
};

export const demoRailFee = (rail: string, send: number) =>
  rail === 'swift'
    ? 15
    : rail === 'wire'
      ? 12
      : /instant|faster|npsb|imps|npp|ibft/.test(rail)
        ? 1.5
        : Math.max(0.75, send * 0.004);

export const demoMfsQuote = (params: Record<string, any>) => {
  const source = String(params.currency ?? 'USD').toUpperCase();
  const payout = String(params.payout_currency ?? 'BDT').toUpperCase();
  const spread = source === payout ? 0 : 0.004;
  const rate =
    ((DEMO_PAYOUT_RATES[payout] ?? 1) / (DEMO_PAYOUT_RATES[source] ?? DEMO_RATES[source] ?? 1)) * (1 - spread);
  const typed = toNumber(params.amount, 0);
  const sendSide = String(params.amount_side ?? 'receive') === 'send';
  // Covering the cash-out fee: they keep the typed amount, so a little more goes out.
  const cashOutPercent =
    payout === 'BDT' ? 1.85 : payout === 'PKR' || payout === 'PHP' ? 2 : payout === 'KES' ? 1.5 : 0;
  const base = sendSide ? typed * rate : typed;
  const cashOut = Number(((base * cashOutPercent) / 100).toFixed(2));
  const receive = base + (params.cover_cash_out === true || params.cover_cash_out === 'true' ? cashOut : 0);
  const send = sendSide ? typed : receive / rate;
  const fee = 1.99;
  return {
    quote_id: `mq-${Date.now()}`,
    source_currency: source,
    payout_currency: payout,
    rate: Number(rate.toFixed(6)),
    send_amount: Number(send.toFixed(2)),
    recipient_gets: Number(receive.toFixed(2)),
    payout_amount: Number(receive.toFixed(2)),
    source_fee: fee,
    total_debit: Number((send + fee).toFixed(2)),
    cash_out_fee: cashOut,
    incentive_amount: payout === 'BDT' ? Number((receive * 0.025).toFixed(2)) : 0,
    limit_remaining: 5000,
    available_balance: balanceOf(source),
    expires_at: source === payout ? undefined : new Date(Date.now() + 30_000).toISOString(),
    settlement_eta: 'Usually arrives in seconds',
  };
};

export const demoBankQuote = (params: Record<string, any>) => {
  const source = String(params.currency ?? 'USD').toUpperCase();
  const payout = String(params.payout_currency ?? source).toUpperCase();
  const spread = source === payout ? 0 : 0.005;
  const rate =
    ((DEMO_PAYOUT_RATES[payout] ?? 1) / (DEMO_PAYOUT_RATES[source] ?? DEMO_RATES[source] ?? 1)) * (1 - spread);
  const typed = toNumber(params.amount, 0);
  const receive = String(params.amount_side ?? 'receive') === 'send' ? typed * rate : typed;
  const send = String(params.amount_side ?? 'receive') === 'send' ? typed : receive / rate;
  const fee = Number(demoRailFee(String(params.rail ?? params.transfer_type ?? 'standard'), send).toFixed(2));
  const total = Number((send + fee).toFixed(2));
  return {
    quote_id: `bq-${Date.now()}`,
    currency: source,
    payout_currency: payout,
    rate: Number(rate.toFixed(6)),
    send_amount: Number(send.toFixed(2)),
    recipient_gets: Number(receive.toFixed(2)),
    amount: Number(receive.toFixed(2)),
    fee,
    total_debit: total,
    available_balance: balanceOf(source),
    limit_remaining: 10000,
    expires_at: source === payout ? undefined : new Date(Date.now() + 30_000).toISOString(),
    fx_label: `1 ${source} = ${rate.toFixed(rate >= 10 ? 2 : 4)} ${payout}`,
    settlement_eta: 'Same day',
  };
};
