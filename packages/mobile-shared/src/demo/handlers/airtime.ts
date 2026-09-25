import {
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  fail,
  makeMockReference,
  nowIso,
  ok,
  pushTx,
  rateBetween,
  setWalletBalance,
  simpleReceipt,
  toNumber,
  walletBalance,
} from '../core';
import { DEMO_AIRTIME, demoRecharges, serializeDemoOperator, serializeDemoRecharges } from '../fixtures/airtime';
import { UI_ROUTES } from '../../lib/api/routes';
import { getActiveCurrency } from '../../lib/money/currencyStore';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.airtime.countries) {
    return ok({
      countries: Object.entries(DEMO_AIRTIME).map(([code, row]) => ({
        iso_name: code,
        name: row.name,
        calling_codes: [row.calling],
        currency_code: row.currency,
      })),
      provider: 'demo',
    });
  }
  if (path.startsWith('/airtime/operators-by-country/')) {
    const code = String(path.split('/').pop() ?? '').toUpperCase();
    const country = DEMO_AIRTIME[code];
    return ok({
      country: code,
      operators: (country?.operators ?? []).map((operator) => serializeDemoOperator(operator, code)),
      wallet_currency: getActiveCurrency(),
      provider: 'demo',
    });
  }
  if (path === UI_ROUTES.airtime.detectOperator) {
    const code = String(params?.country_code ?? '').toUpperCase();
    const phoneNumber = String(params?.phone_number ?? '').replace(/\D/g, '');
    const country = DEMO_AIRTIME[code];
    // Only the prefixes we know answer straight away; the rest are picked by hand.
    const matched = (country?.operators ?? []).find((operator) =>
      (operator.prefixes ?? []).some((prefix) => phoneNumber.startsWith(prefix)),
    );
    if (matched) {
      return ok({ matched: true, operator: serializeDemoOperator(matched, code), provider: 'demo' });
    }
    return ok({
      matched: false,
      operator: null,
      provider: 'demo',
      message: 'Operator could not be detected for this number. Select it manually.',
    });
  }
  if (path.startsWith('/airtime/verify-receipt')) return ok(simpleReceipt(`AIRTIME-${Date.now()}`));
  if (path === UI_ROUTES.airtime.history) {
    const records = serializeDemoRecharges();
    return ok({ histories: records, top_ups: records, pagination: { total: records.length } });
  }

  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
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
    const countryCode = String(payload.country_code ?? '').toUpperCase();
    demoRecharges.splice(
      0,
      demoRecharges.length,
      ...[
        {
          trx: tx.reference,
          recipient: String(payload.phone_number ?? ''),
          country_code: countryCode,
          operator_id: toNumber(payload.operator_id, 0),
          operator_name: String(payload.operator_name ?? 'Airtime'),
          amount,
          wallet_currency: getActiveCurrency(),
          status: 'COMPLETED',
          created_at: tx.created_at,
        },
        ...demoRecharges.filter((row) => row.recipient !== String(payload.phone_number ?? '')),
      ].slice(0, 10),
    );

    return ok({
      wallet: {
        bill_payment: {
          bill_payment_id: `airtime-${Date.now()}`,
          amount,
          fee: 0,
          net_amount: amount,
          status: 'COMPLETED',
          status_text: 'Completed',
          created_at: tx.created_at,
          account_number: payload.phone_number,
        },
        transaction: tx,
        new_balance: nextBalance,
        new_balance_currency: getActiveCurrency(),
      },
      airtime: {
        provider: 'demo',
        provider_status: 'SUCCESSFUL',
        wallet_amount: amount,
        wallet_currency: getActiveCurrency(),
        delivered_amount: Number(
          (
            amount * rateBetween(getActiveCurrency(), DEMO_AIRTIME[countryCode]?.currency ?? getActiveCurrency())
          ).toFixed(2),
        ),
        delivered_currency: DEMO_AIRTIME[countryCode]?.currency ?? getActiveCurrency(),
      },
      receipt: simpleReceipt(tx.reference).receipt,
    });
  }
  return undefined;
}

export const airtimeRoutes: DemoRoutes = { get, post };
