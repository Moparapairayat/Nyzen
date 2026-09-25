import { rateBetween } from '../core';
import { getActiveCurrency } from '../../lib/money/currencyStore';

export type DemoAirtimeOperator = {
  id: number;
  name: string;
  /** Number prefixes this operator answers to, where we know them. */
  prefixes?: string[];
  usdAmounts: number[];
  packs?: Array<{ usd: number; description: string }>;
  data?: boolean;
  minUsd: number;
  maxUsd: number;
};

/** Enough of the world's operators for the demo to behave like the real provider. */
export const DEMO_AIRTIME: Record<
  string,
  { name: string; calling: string; currency: string; operators: DemoAirtimeOperator[] }
> = {
  BD: {
    name: 'Bangladesh',
    calling: '880',
    currency: 'BDT',
    operators: [
      { id: 101, name: 'Grameenphone', prefixes: ['013', '017'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      { id: 102, name: 'Robi', prefixes: ['018'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      { id: 103, name: 'Airtel Bangladesh', prefixes: ['016'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      { id: 104, name: 'Banglalink', prefixes: ['014', '019'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      { id: 105, name: 'Teletalk', prefixes: ['015'], usdAmounts: [1, 2, 4, 8], minUsd: 0.2, maxUsd: 80 },
      {
        id: 106,
        name: 'Grameenphone Data',
        prefixes: ['013', '017'],
        data: true,
        usdAmounts: [],
        minUsd: 0.8,
        maxUsd: 25,
        packs: [
          { usd: 0.8, description: '1 GB · 7 days' },
          { usd: 1.6, description: '3 GB · 30 days' },
          { usd: 3.2, description: '10 GB · 30 days' },
          { usd: 6.5, description: '25 GB · 30 days' },
        ],
      },
    ],
  },
  IN: {
    name: 'India',
    calling: '91',
    currency: 'INR',
    operators: [
      { id: 201, name: 'Airtel India', usdAmounts: [2, 4, 7, 12], minUsd: 0.5, maxUsd: 60 },
      { id: 202, name: 'Jio', usdAmounts: [2, 4, 7, 12], minUsd: 0.5, maxUsd: 60 },
      { id: 203, name: 'Vi India', usdAmounts: [2, 4, 7, 12], minUsd: 0.5, maxUsd: 60 },
    ],
  },
  PK: {
    name: 'Pakistan',
    calling: '92',
    currency: 'PKR',
    operators: [
      { id: 301, name: 'Jazz', usdAmounts: [2, 4, 8, 15], minUsd: 0.5, maxUsd: 60 },
      { id: 302, name: 'Zong', usdAmounts: [2, 4, 8, 15], minUsd: 0.5, maxUsd: 60 },
      { id: 303, name: 'Telenor Pakistan', usdAmounts: [2, 4, 8, 15], minUsd: 0.5, maxUsd: 60 },
    ],
  },
  US: {
    name: 'United States',
    calling: '1',
    currency: 'USD',
    operators: [
      { id: 401, name: 'AT&T', usdAmounts: [10, 20, 30, 50], minUsd: 5, maxUsd: 100 },
      { id: 402, name: 'T-Mobile US', usdAmounts: [10, 20, 30, 50], minUsd: 5, maxUsd: 100 },
      { id: 403, name: 'Verizon', usdAmounts: [10, 20, 30, 50], minUsd: 5, maxUsd: 100 },
    ],
  },
  GB: {
    name: 'United Kingdom',
    calling: '44',
    currency: 'GBP',
    operators: [
      { id: 501, name: 'EE', usdAmounts: [8, 13, 20, 30], minUsd: 5, maxUsd: 80 },
      { id: 502, name: 'Vodafone UK', usdAmounts: [8, 13, 20, 30], minUsd: 5, maxUsd: 80 },
      { id: 503, name: 'O2 UK', usdAmounts: [8, 13, 20, 30], minUsd: 5, maxUsd: 80 },
    ],
  },
  AE: {
    name: 'United Arab Emirates',
    calling: '971',
    currency: 'AED',
    operators: [
      { id: 601, name: 'Etisalat', usdAmounts: [6, 14, 28, 55], minUsd: 3, maxUsd: 100 },
      { id: 602, name: 'du', usdAmounts: [6, 14, 28, 55], minUsd: 3, maxUsd: 100 },
    ],
  },
  SA: {
    name: 'Saudi Arabia',
    calling: '966',
    currency: 'SAR',
    operators: [
      { id: 701, name: 'STC', usdAmounts: [8, 14, 27, 54], minUsd: 3, maxUsd: 100 },
      { id: 702, name: 'Mobily', usdAmounts: [8, 14, 27, 54], minUsd: 3, maxUsd: 100 },
    ],
  },
  MY: {
    name: 'Malaysia',
    calling: '60',
    currency: 'MYR',
    operators: [
      { id: 801, name: 'Maxis', usdAmounts: [3, 7, 12, 22], minUsd: 1, maxUsd: 60 },
      { id: 802, name: 'Celcom', usdAmounts: [3, 7, 12, 22], minUsd: 1, maxUsd: 60 },
    ],
  },
  PH: {
    name: 'Philippines',
    calling: '63',
    currency: 'PHP',
    operators: [
      { id: 901, name: 'Globe Telecom', usdAmounts: [2, 5, 9, 18], minUsd: 1, maxUsd: 50 },
      { id: 902, name: 'Smart', usdAmounts: [2, 5, 9, 18], minUsd: 1, maxUsd: 50 },
    ],
  },
  NG: {
    name: 'Nigeria',
    calling: '234',
    currency: 'NGN',
    operators: [
      { id: 1001, name: 'MTN Nigeria', usdAmounts: [2, 5, 10, 20], minUsd: 0.5, maxUsd: 50 },
      { id: 1002, name: 'Airtel Nigeria', usdAmounts: [2, 5, 10, 20], minUsd: 0.5, maxUsd: 50 },
      { id: 1003, name: 'Glo', usdAmounts: [2, 5, 10, 20], minUsd: 0.5, maxUsd: 50 },
    ],
  },
};

/** A dollar figure in the wallet's own money, rounded the way that currency reads. */
export const demoWalletAmount = (usd: number) => {
  const active = getActiveCurrency();
  const value = usd * rateBetween('USD', active);
  return value >= 100 ? Math.round(value / 10) * 10 : Number(value.toFixed(2));
};

export const serializeDemoOperator = (operator: DemoAirtimeOperator, countryCode: string) => {
  const active = getActiveCurrency();
  const packs = (operator.packs ?? []).map((pack) => ({
    amount: demoWalletAmount(pack.usd),
    description: pack.description,
  }));

  return {
    id: operator.id,
    name: operator.name,
    logo_urls: [],
    suggested_amounts: operator.usdAmounts.map(demoWalletAmount),
    fixed_amounts: packs.map((pack) => pack.amount),
    fixed_amount_details: packs,
    is_data_product: Boolean(operator.data),
    is_bundle_product: false,
    is_pin_product: false,
    denomination_type: operator.packs?.length ? 'FIXED' : 'RANGE',
    sender_currency_code: active,
    destination_currency_code: DEMO_AIRTIME[countryCode]?.currency ?? active,
    supports_local_amounts: true,
    wallet_currency: active,
    wallet_min_amount: demoWalletAmount(operator.minUsd),
    wallet_max_amount: demoWalletAmount(operator.maxUsd),
  };
};

export type DemoRecharge = {
  trx: string;
  recipient: string;
  country_code: string;
  operator_id: number;
  operator_name: string;
  amount: number;
  wallet_currency: string;
  status: string;
  created_at: string;
};

export const demoRecharges: DemoRecharge[] = [
  {
    trx: 'AIR-2210',
    recipient: '01711220334',
    country_code: 'BD',
    operator_id: 101,
    operator_name: 'Grameenphone',
    amount: 2,
    wallet_currency: 'USD',
    status: 'COMPLETED',
    created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  {
    trx: 'AIR-2199',
    recipient: '01812330221',
    country_code: 'BD',
    operator_id: 102,
    operator_name: 'Robi',
    amount: 4,
    wallet_currency: 'USD',
    status: 'COMPLETED',
    created_at: new Date(Date.now() - 11 * 86400000).toISOString(),
  },
];

/** "2 days ago" style, the way the API words it. */
export const demoRelativeTime = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return 'today';
  if (days === 1) return '1 day ago';
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? '1 month ago' : `${months} months ago`;
};

export const serializeDemoRecharges = () =>
  demoRecharges.map((row) => ({
    ...row,
    reference: row.trx,
    status_text: row.status === 'COMPLETED' ? 'Completed' : 'Processing',
    created_at_diff: demoRelativeTime(row.created_at),
    biller: row.operator_name,
    account_number: `${row.country_code}:${row.recipient}`,
    category: 'airtime',
  }));
