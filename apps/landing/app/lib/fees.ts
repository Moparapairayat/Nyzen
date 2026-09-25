/**
 * What NyZen charges, in one place for the Pricing section and the fees page. Each figure is the
 * one the backend charges today; when a price changes there, change it here too.
 *
 *   card issue fee      backend config services.strowallet.card_issue_fee (STROWALLET_CARD_ISSUE_FEE)
 *   first card top-up   VirtualCardController prefund default
 *   account details     the currency's account template (setup and monthly fee)
 *   conversion          config fx.spread_percent (FX_SPREAD_PERCENT) and fx.min_amount
 *   bank transfers      BankingController transfer types
 *   mobile wallets      ServiceCatalog MFS providers
 *   bills, education    BillPayCatalog, ServiceCatalog institutions
 */

export const CARD = { issueFee: 10, firstTopUp: 5, currency: 'USD' } as const;

export const ACCOUNTS = [
  { code: 'USD' as const, name: 'US dollar account', open: '$12', monthly: '$3' },
  { code: 'GBP' as const, name: 'British pound account', open: '£10', monthly: '£2.50' },
  { code: 'BDT' as const, name: 'Bangladeshi taka account', open: '৳500', monthly: '৳99' },
];

export const FX = { spreadPercent: 0.5, minimum: 'the equivalent of 1 unit of the currency you convert from' } as const;

export const BANK_TRANSFERS: Array<{ currency: string; tiers: Array<{ label: string; fee: string; eta: string; limits: string }> }> = [
  {
    currency: 'BDT',
    tiers: [
      { label: 'Standard', fee: '৳25 + 0.15%', eta: 'Same day', limits: '৳100 – ৳500,000' },
      { label: 'Priority', fee: '৳45 + 0.25%', eta: 'Within 1 hour', limits: '৳100 – ৳500,000' },
      { label: 'International', fee: '৳650 + 0.6%', eta: '1–2 business days', limits: '৳500 – ৳1,000,000' },
    ],
  },
  {
    currency: 'GBP',
    tiers: [
      { label: 'Standard', fee: '£0.65 + 0.15%', eta: 'Same day', limits: '£5 – £5,000' },
      { label: 'Priority', fee: '£1.10 + 0.25%', eta: 'Within 1 hour', limits: '£5 – £10,000' },
      { label: 'International', fee: '£4.00 + 0.6%', eta: '1–2 business days', limits: '£10 – £15,000' },
    ],
  },
  {
    currency: 'USD and others',
    tiers: [
      { label: 'Standard', fee: '0.75 + 0.15%', eta: 'Same day', limits: '5 – 5,000' },
      { label: 'Priority', fee: '1.25 + 0.25%', eta: 'Within 1 hour', limits: '5 – 10,000' },
      { label: 'International', fee: '6.00 + 0.6%', eta: '1–2 business days', limits: '10 – 25,000' },
    ],
  },
];

export const MOBILE_WALLETS = [
  { name: 'bKash', fee: '৳8', limits: '৳50 – ৳25,000' },
  { name: 'Nagad', fee: '৳7', limits: '৳50 – ৳25,000' },
  { name: 'Rocket', fee: '৳9', limits: '৳50 – ৳25,000' },
  { name: 'Upay', fee: '৳7', limits: '৳50 – ৳25,000' },
];
