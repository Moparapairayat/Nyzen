import {
  type DemoResult,
  type DemoRoutes,
  type RequestConfig,
  buildWalletSummary,
  fail,
  makeMockReference,
  nowIso,
  ok,
  pushTx,
  setWalletBalance,
  simpleReceipt,
  state,
  toNumber,
  walletBalance,
} from '../core';
import { demoSavedBillers, serializeSavedBillers, withDemoLogos } from '../fixtures/billers';
import { UI_ROUTES } from '../../lib/api/routes';

function get(path: string, params: Record<string, any>): DemoResult {
  if (path === UI_ROUTES.user.walletBillPayCreate) {
    return ok({
      categories: [
        {
          id: 'electricity',
          name: 'Electricity',
          icon: 'flash-outline',
          color: '#F97316',
          description: 'Postpaid and prepaid electricity bills in Bangladesh.',
        },
        {
          id: 'gas',
          name: 'Gas',
          icon: 'flame-outline',
          color: '#EF4444',
          description: 'Residential and commercial gas utility bills.',
        },
        {
          id: 'water',
          name: 'Water',
          icon: 'water-outline',
          color: '#0EA5E9',
          description: 'Water and city utility bills.',
        },
        {
          id: 'internet',
          name: 'Internet',
          icon: 'wifi-outline',
          color: '#6366F1',
          description: 'Bangladesh ISP and broadband subscriptions.',
        },
        { id: 'tv', name: 'TV', icon: 'tv-outline', color: '#22C55E', description: 'DTH and TV subscription bills.' },
        {
          id: 'government',
          name: 'Government fees',
          icon: 'document-text-outline',
          color: '#7C3AED',
          description: 'NID, passport, BRTA and land tax payments.',
        },
        {
          id: 'insurance',
          name: 'Insurance',
          icon: 'shield-checkmark-outline',
          color: '#2563EB',
          description: 'Life and general insurance premiums.',
        },
      ],
      billers: withDemoLogos({
        electricity: [
          {
            id: 'dpdc',
            name: 'DPDC',
            code: 'DPDC',
            account_label: 'Consumer Number',
            account_placeholder: 'Enter DPDC consumer number',
            field_hint: 'Use the consumer number printed on your DPDC bill.',
            min_amount: 100,
            max_amount: 50000,
            fee_bdt: 10,
            settlement_eta: 'Processing within 30 minutes',
            supports_billing_month: true,
          },
          {
            id: 'desco',
            name: 'DESCO',
            code: 'DESCO',
            account_label: 'Customer Number',
            account_placeholder: 'Enter DESCO customer number',
            field_hint: 'Use your DESCO customer number exactly as printed.',
            min_amount: 100,
            max_amount: 50000,
            fee_bdt: 10,
            settlement_eta: 'Processing within 30 minutes',
            supports_billing_month: true,
          },
          {
            id: 'nesco',
            name: 'NESCO',
            code: 'NESCO',
            account_label: 'Consumer Number',
            account_placeholder: 'Enter NESCO consumer number',
            field_hint: 'Use the consumer number from your NESCO invoice.',
            min_amount: 100,
            max_amount: 50000,
            fee_bdt: 10,
            settlement_eta: 'Processing within 30 minutes',
            supports_billing_month: true,
          },
          {
            id: 'breb',
            name: 'BREB',
            code: 'BREB',
            account_label: 'Meter Number',
            account_placeholder: 'Enter BREB meter number',
            field_hint: 'Use the BREB meter number linked to your bill.',
            min_amount: 100,
            max_amount: 50000,
            fee_bdt: 12,
            settlement_eta: 'Processing within 45 minutes',
            supports_billing_month: true,
          },
        ],
        gas: [
          {
            id: 'titas',
            name: 'Titas Gas',
            code: 'TITAS',
            account_label: 'Customer Code',
            account_placeholder: 'Enter Titas customer code',
            field_hint: 'Use the customer code printed on your Titas bill.',
            min_amount: 100,
            max_amount: 30000,
            fee_bdt: 10,
            settlement_eta: 'Processing within 30 minutes',
            supports_customer_name: true,
            supports_billing_month: true,
          },
          {
            id: 'karnaphuli',
            name: 'Karnaphuli Gas',
            code: 'KGL',
            account_label: 'Customer Number',
            account_placeholder: 'Enter Karnaphuli customer number',
            field_hint: 'Use the customer number shown on the gas bill.',
            min_amount: 100,
            max_amount: 30000,
            fee_bdt: 10,
            settlement_eta: 'Processing within 45 minutes',
            supports_customer_name: true,
            supports_billing_month: true,
          },
          {
            id: 'bakhrabad',
            name: 'Bakhrabad Gas',
            code: 'BGL',
            account_label: 'Customer Number',
            account_placeholder: 'Enter Bakhrabad customer number',
            field_hint: 'Use the customer number linked to your Bakhrabad account.',
            min_amount: 100,
            max_amount: 30000,
            fee_bdt: 10,
            settlement_eta: 'Processing within 45 minutes',
            supports_customer_name: true,
            supports_billing_month: true,
          },
        ],
        water: [
          {
            id: 'dhaka_wasa',
            name: 'Dhaka WASA',
            code: 'DWASA',
            account_label: 'Customer Number',
            account_placeholder: 'Enter Dhaka WASA customer number',
            field_hint: 'Use the WASA customer number from your utility invoice.',
            min_amount: 50,
            max_amount: 20000,
            fee_bdt: 8,
            settlement_eta: 'Processing within 45 minutes',
            supports_customer_name: true,
            supports_billing_month: true,
          },
          {
            id: 'chattogram_wasa',
            name: 'Chattogram WASA',
            code: 'CWASA',
            account_label: 'Holding Number',
            account_placeholder: 'Enter Chattogram WASA holding number',
            field_hint: 'Use the holding or customer number from your bill.',
            min_amount: 50,
            max_amount: 20000,
            fee_bdt: 8,
            settlement_eta: 'Processing within 45 minutes',
            supports_customer_name: true,
            supports_billing_month: true,
          },
          {
            id: 'khulna_wasa',
            name: 'Khulna WASA',
            code: 'KWASA',
            account_label: 'Customer Number',
            account_placeholder: 'Enter Khulna WASA customer number',
            field_hint: 'Use the customer number printed on your Khulna WASA bill.',
            min_amount: 50,
            max_amount: 20000,
            fee_bdt: 8,
            settlement_eta: 'Processing within 45 minutes',
            supports_customer_name: true,
            supports_billing_month: true,
          },
        ],
        internet: [
          {
            id: 'link3',
            name: 'Link3',
            code: 'LINK3',
            account_label: 'Customer ID',
            account_placeholder: 'Enter Link3 customer ID',
            field_hint: 'Use the customer ID from your ISP invoice or app.',
            min_amount: 200,
            max_amount: 15000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 20 minutes',
            supports_customer_name: true,
          },
          {
            id: 'amber_it',
            name: 'Amber IT',
            code: 'AMBERIT',
            account_label: 'Customer ID',
            account_placeholder: 'Enter Amber IT customer ID',
            field_hint: 'Use your Amber IT customer ID exactly as issued.',
            min_amount: 200,
            max_amount: 15000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 20 minutes',
            supports_customer_name: true,
          },
          {
            id: 'carnival',
            name: 'Carnival Internet',
            code: 'CARNIVAL',
            account_label: 'Customer ID',
            account_placeholder: 'Enter Carnival customer ID',
            field_hint: 'Use the customer identifier shown on your Carnival invoice.',
            min_amount: 200,
            max_amount: 15000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 20 minutes',
            supports_customer_name: true,
          },
          {
            id: 'dot_internet',
            name: 'Dot Internet',
            code: 'DOTINTERNET',
            account_label: 'Subscriber ID',
            account_placeholder: 'Enter Dot Internet subscriber ID',
            field_hint: 'Use the subscriber ID from your Dot Internet account.',
            min_amount: 200,
            max_amount: 15000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 20 minutes',
            supports_customer_name: true,
          },
          {
            id: 'btcl',
            name: 'BTCL',
            code: 'BTCL',
            account_label: 'Phone or client number',
            account_placeholder: 'Enter your BTCL client number',
            field_hint: 'The client number printed on your BTCL bill.',
            min_amount: 200,
            max_amount: 15000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 30 minutes',
            supports_customer_name: true,
          },
          {
            id: 'triangle',
            name: 'Triangle Services',
            code: 'TRIANGLE',
            account_label: 'Customer ID',
            account_placeholder: 'Enter Triangle customer ID',
            field_hint: 'The customer ID from your Triangle invoice.',
            min_amount: 200,
            max_amount: 15000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 20 minutes',
            supports_customer_name: true,
          },
          {
            id: 'adn_telecom',
            name: 'ADN Telecom',
            code: 'ADN',
            account_label: 'Customer ID',
            account_placeholder: 'Enter ADN customer ID',
            field_hint: 'The customer ID from your ADN Telecom invoice.',
            min_amount: 200,
            max_amount: 20000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 20 minutes',
            supports_customer_name: true,
          },
        ],
        tv: [
          {
            id: 'akash_dth',
            name: 'Akash DTH',
            code: 'AKASH',
            account_label: 'Subscriber ID',
            account_placeholder: 'Enter Akash subscriber ID',
            field_hint: 'Use the Akash subscriber ID shown in your account.',
            min_amount: 200,
            max_amount: 15000,
            fee_bdt: 12,
            settlement_eta: 'Processing within 20 minutes',
          },
          {
            id: 'realvu',
            name: 'RealVU',
            code: 'REALVU',
            account_label: 'Subscriber ID',
            account_placeholder: 'Enter RealVU subscriber ID',
            field_hint: 'Use the RealVU subscriber identifier from your invoice.',
            min_amount: 200,
            max_amount: 15000,
            fee_bdt: 12,
            settlement_eta: 'Processing within 20 minutes',
          },
        ],
        government: [
          {
            id: 'nid',
            name: 'NID Services',
            code: 'NID',
            account_label: 'NID number',
            account_placeholder: 'Enter your 10 or 17 digit NID number',
            field_hint: 'The number printed on your national ID card.',
            min_amount: 50,
            max_amount: 10000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 1 hour',
            supports_customer_name: true,
          },
          {
            id: 'passport',
            name: 'e-Passport fee',
            code: 'EPP',
            account_label: 'Application ID',
            account_placeholder: 'Enter your e-passport application ID',
            field_hint: 'The application ID on your e-passport slip.',
            min_amount: 1000,
            max_amount: 15000,
            fee_bdt: 20,
            settlement_eta: 'Processing within 1 hour',
            supports_customer_name: true,
          },
          {
            id: 'brta',
            name: 'BRTA',
            code: 'BRTA',
            account_label: 'Vehicle registration number',
            account_placeholder: 'Enter your vehicle registration number',
            field_hint: 'As printed on your vehicle registration papers.',
            min_amount: 100,
            max_amount: 50000,
            fee_bdt: 20,
            settlement_eta: 'Processing within 1 hour',
            supports_customer_name: true,
          },
          {
            id: 'land_tax',
            name: 'Land development tax',
            code: 'LDT',
            account_label: 'Holding number',
            account_placeholder: 'Enter your land holding number',
            field_hint: 'The holding number on your land tax receipt.',
            min_amount: 50,
            max_amount: 50000,
            fee_bdt: 15,
            settlement_eta: 'Processing within 1 hour',
            supports_customer_name: true,
          },
        ],
        insurance: [
          {
            id: 'metlife',
            name: 'MetLife Bangladesh',
            code: 'METLIFE',
            account_label: 'Policy number',
            account_placeholder: 'Enter your MetLife policy number',
            field_hint: 'The policy number on your premium notice.',
            min_amount: 500,
            max_amount: 100000,
            fee_bdt: 20,
            settlement_eta: 'Processing within 1 hour',
            supports_customer_name: true,
            supports_billing_month: true,
          },
          {
            id: 'green_delta',
            name: 'Green Delta Insurance',
            code: 'GDIC',
            account_label: 'Policy number',
            account_placeholder: 'Enter your Green Delta policy number',
            field_hint: 'The policy number on your premium notice.',
            min_amount: 500,
            max_amount: 100000,
            fee_bdt: 20,
            settlement_eta: 'Processing within 1 hour',
            supports_customer_name: true,
            supports_billing_month: true,
          },
          {
            id: 'guardian_life',
            name: 'Guardian Life Insurance',
            code: 'GLIL',
            account_label: 'Policy number',
            account_placeholder: 'Enter your Guardian Life policy number',
            field_hint: 'The policy number on your premium notice.',
            min_amount: 500,
            max_amount: 100000,
            fee_bdt: 20,
            settlement_eta: 'Processing within 1 hour',
            supports_customer_name: true,
            supports_billing_month: true,
          },
          {
            id: 'pragati_life',
            name: 'Pragati Life Insurance',
            code: 'PLIL',
            account_label: 'Policy number',
            account_placeholder: 'Enter your Pragati Life policy number',
            field_hint: 'The policy number on your premium notice.',
            min_amount: 500,
            max_amount: 100000,
            fee_bdt: 20,
            settlement_eta: 'Processing within 1 hour',
            supports_customer_name: true,
            supports_billing_month: true,
          },
        ],
      }),
      recent_bills: state.transactions
        .filter((tx) => tx.type === 'bill_pay')
        .slice(0, 6)
        .map((tx, index) => ({
          bill_payment_id: `bill-${index + 1}`,
          trx: tx.reference,
          category: String(tx.metadata?.category ?? '').trim(),
          biller: String(tx.counterparty?.name ?? 'Biller').trim(),
          account_number: String(tx.metadata?.account_number ?? '').trim(),
          amount: Number(tx.metadata?.payout_amount ?? tx.amount ?? 0),
          currency: String(tx.metadata?.payout_currency ?? 'BDT'),
          created_at: tx.created_at,
          created_at_diff: tx.created_at,
        })),
      saved_billers: serializeSavedBillers(),
      payout_currency: 'BDT',
      source: {
        wallet: buildWalletSummary().wallet,
        wallets: [buildWalletSummary().wallet],
        supported_currencies: [{ currency: 'USD' }, { currency: 'BDT' }],
        active_currency: 'USD',
      },
    });
  }
  if (path === UI_ROUTES.user.walletBillPayPreview) {
    const amount = toNumber(params.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const currency =
      String(params.currency ?? 'USD')
        .trim()
        .toUpperCase() || 'USD';
    const feeBdt = 10;
    const fxRate = currency === 'BDT' ? 1 : 122;
    const sourceAmount = currency === 'BDT' ? amount : Number((amount / fxRate).toFixed(2));
    const sourceFee = currency === 'BDT' ? feeBdt : Number((feeBdt / fxRate).toFixed(2));
    const totalDebit = Number((sourceAmount + sourceFee).toFixed(2));
    if (totalDebit > walletBalance()) fail('Insufficient balance.', 422);
    return ok({
      category: { id: String(params.category ?? 'electricity'), name: String(params.category ?? 'Electricity') },
      biller: {
        id: String(params.biller_id ?? params.biller ?? 'dpdc'),
        name: String(params.biller ?? 'DPDC'),
        account_label: 'Customer Number',
      },
      customer_reference: {
        label: 'Customer Number',
        value: String(params.account_number ?? ''),
      },
      source: {
        wallet: {
          currency,
          available_balance: walletBalance(),
        },
        country_code: 'BD',
        payout_currency: 'BDT',
      },
      quote: {
        can_pay: true,
        available_balance: walletBalance(),
        source_currency: currency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        total_debit: totalDebit,
        payout_currency: 'BDT',
        payout_amount: amount,
        recipient_gets: amount,
        service_fee_bdt: feeBdt,
        fx_rate: fxRate,
        fx_label: currency === 'BDT' ? 'Paid directly from your BDT wallet balance.' : `1 ${currency} = ${fxRate} BDT`,
        settlement_eta: 'Processing within 30 minutes',
      },
    });
  }
  if (path === UI_ROUTES.user.walletBillPayHistory) {
    const rows = state.transactions
      .filter((tx) => tx.type === 'bill_pay')
      .map((tx, index) => ({
        id: index + 1,
        trx: tx.reference,
        reference: tx.reference,
        trx_type: '-',
        amount: Number(tx.amount ?? 0),
        charge: Number(tx.fee ?? 0),
        total_amount: Number(tx.metadata?.source_total_debit ?? tx.net_amount ?? tx.amount ?? 0),
        final_amount: Number(tx.metadata?.payout_amount ?? tx.amount ?? 0),
        currency: String(tx.currency ?? 'USD'),
        type: 'bill_pay',
        remark: 'bill_pay',
        status: String(tx.status ?? 'PROCESSING').toUpperCase(),
        status_text: String(tx.status ?? 'PROCESSING').toUpperCase(),
        created_at: tx.created_at,
        created_at_diff: tx.created_at,
        note: tx.note,
        bill_payment_id: `bill-${index + 1}`,
        category: String(tx.metadata?.category ?? '').trim(),
        biller: String(tx.counterparty?.name ?? 'Biller').trim(),
        account_number: String(tx.metadata?.account_number ?? '').trim(),
        source_currency: String(tx.metadata?.source_currency ?? tx.currency ?? 'USD'),
        source_amount: Number(tx.metadata?.source_amount ?? tx.amount ?? 0),
        source_fee: Number(tx.metadata?.source_fee ?? tx.fee ?? 0),
        source_total_debit: Number(tx.metadata?.source_total_debit ?? tx.net_amount ?? tx.amount ?? 0),
        payout_currency: String(tx.metadata?.payout_currency ?? 'BDT'),
        payout_amount: Number(tx.metadata?.payout_amount ?? tx.amount ?? 0),
        recipient_gets: Number(tx.metadata?.recipient_gets ?? tx.metadata?.payout_amount ?? tx.amount ?? 0),
        fx_label: String(tx.metadata?.fx_label ?? ''),
        settlement_eta: String(tx.metadata?.settlement_eta ?? 'Processing within 30 minutes'),
        timeline: Array.isArray(tx.metadata?.timeline) ? tx.metadata.timeline : [],
      }));
    return ok({ utility_bills: rows, pagination: { total: rows.length } });
  }
  return undefined;
}

function post(path: string, payload: Record<string, any>, config?: RequestConfig): DemoResult {
  if (path === UI_ROUTES.user.walletBillPaySavedDelete) {
    const ids = (Array.isArray(payload.ids) ? payload.ids : []).map((value: unknown) => Number(value));
    const before = demoSavedBillers.length;
    demoSavedBillers.splice(0, demoSavedBillers.length, ...demoSavedBillers.filter((row) => !ids.includes(row.id)));
    return ok({ deleted: before - demoSavedBillers.length, saved_billers: serializeSavedBillers() });
  }
  if (path === UI_ROUTES.user.walletBillPayCreate) {
    const amount = toNumber(payload.amount, 0);
    if (amount <= 0) fail('Amount must be greater than zero.', 422);
    const currency =
      String(payload.currency ?? 'USD')
        .trim()
        .toUpperCase() || 'USD';
    const feeBdt = 10;
    const fxRate = currency === 'BDT' ? 1 : 122;
    const sourceAmount = currency === 'BDT' ? amount : Number((amount / fxRate).toFixed(2));
    const sourceFee = currency === 'BDT' ? feeBdt : Number((feeBdt / fxRate).toFixed(2));
    const totalDebit = Number((sourceAmount + sourceFee).toFixed(2));
    if (totalDebit > walletBalance()) fail('Insufficient balance.', 422);
    const nextBalance = setWalletBalance(walletBalance() - totalDebit);
    // Like the real API: a paid bill is saved to pay again, once per account.
    const billerId = String(payload.biller_id ?? '').trim();
    const accountNumber = String(payload.account_number ?? '').trim();
    if (billerId && accountNumber) {
      const existing = demoSavedBillers.find(
        (row) => row.biller_id === billerId && row.account_number === accountNumber,
      );
      if (existing) {
        existing.last_amount = amount;
        existing.last_paid_at = nowIso();
      } else {
        demoSavedBillers.push({
          id: Math.max(0, ...demoSavedBillers.map((row) => row.id)) + 1,
          category: String(payload.category ?? '').trim(),
          biller_id: billerId,
          biller_name: String(payload.biller ?? billerId).trim(),
          account_number: accountNumber,
          customer_name: payload.customer_name ? String(payload.customer_name) : null,
          last_amount: amount,
          last_paid_at: nowIso(),
        });
      }
    }
    const timeline = [
      {
        code: 'submitted',
        label: 'Submitted',
        description: 'Your bill payment request was submitted successfully.',
        at: nowIso(),
        state: 'done',
      },
      {
        code: 'bill_validation',
        label: 'Bill Validation',
        description: 'NyZen is validating the biller and customer reference.',
        at: null,
        state: 'active',
      },
      {
        code: 'provider_processing',
        label: 'Provider Processing',
        description: 'The payment will be pushed to the selected Bangladesh biller.',
        at: null,
        state: 'todo',
      },
      {
        code: 'completed',
        label: 'Completed',
        description: 'The biller confirms the bill as paid.',
        at: null,
        state: 'todo',
      },
    ];
    const tx = pushTx({
      reference: makeMockReference('T'),
      direction: 'debit',
      amount: sourceAmount,
      fee: sourceFee,
      net_amount: totalDebit,
      type: 'bill_pay',
      status: 'processing',
      created_at: nowIso(),
      note: payload.note,
      counterparty: { type: 'BILLER', name: String(payload.biller ?? 'Biller') },
      metadata: {
        category: payload.category,
        biller: String(payload.biller ?? 'Biller'),
        biller_id: String(payload.biller_id ?? payload.biller ?? 'biller'),
        account_number: payload.account_number,
        customer_name: payload.customer_name,
        billing_month: payload.billing_month,
        source_currency: currency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        source_total_debit: totalDebit,
        payout_currency: 'BDT',
        payout_amount: amount,
        recipient_gets: amount,
        fx_rate: fxRate,
        fx_label: currency === 'BDT' ? 'Paid directly from your BDT wallet balance.' : `1 ${currency} = ${fxRate} BDT`,
        settlement_eta: 'Processing within 30 minutes',
        timeline,
      },
    });
    return ok({
      wallet: {
        bill_payment: {
          bill_payment_id: `bill-${Date.now()}`,
          amount,
          bill_amount: amount,
          bill_currency: 'BDT',
          wallet_debit_amount: totalDebit,
          wallet_debit_currency: currency,
          fee: sourceFee,
          net_amount: amount,
          status: 'PROCESSING',
          status_text: 'Processing',
          created_at: tx.created_at,
          account_number: payload.account_number,
          biller: payload.biller,
          category: payload.category,
          timeline,
        },
        transaction: tx,
        new_balance: nextBalance,
      },
      preview: {
        source_currency: currency,
        source_amount: sourceAmount,
        source_fee: sourceFee,
        total_debit: totalDebit,
        payout_currency: 'BDT',
        payout_amount: amount,
        recipient_gets: amount,
        fx_rate: fxRate,
        fx_label: currency === 'BDT' ? 'Paid directly from your BDT wallet balance.' : `1 ${currency} = ${fxRate} BDT`,
        settlement_eta: 'Processing within 30 minutes',
      },
      receipt: simpleReceipt(tx.reference).receipt,
    });
  }
  return undefined;
}

export const billPayRoutes: DemoRoutes = { get, post };
