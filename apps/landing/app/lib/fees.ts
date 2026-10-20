/**
 * What NyZen charges, in one place for the Pricing section and the fees page. Each figure is the
 * one the backend charges today; when a price changes there, change it here too.
 *
 *   card issue fee      backend config services.cards.issue_fee (CARD_ISSUE_FEE)
 *   first card top-up   VirtualCardController prefund default
 *   account details     the currency's account template (setup and monthly fee)
 *   conversion          config fx.spread_percent (FX_SPREAD_PERCENT) and fx.min_amount
 *   bank transfers      BankingController transfer types (banks in Bangladesh, in taka)
 *   mobile wallets      ServiceCatalog MFS providers
 *   bills, education    BillPayCatalog, ServiceCatalog institutions
 */

export const CARD = { issueFee: 10, firstTopUp: 5, currency: 'USD' } as const;

export const ACCOUNTS = [
  { code: 'USD' as const, name: 'US dollar account', open: '$12', monthly: '$3' },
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
];

export const MOBILE_WALLETS = [
  { name: 'bKash', fee: '৳8', limits: '৳50 – ৳25,000' },
  { name: 'Nagad', fee: '৳7', limits: '৳50 – ৳25,000' },
  { name: 'Rocket', fee: '৳9', limits: '৳50 – ৳25,000' },
  { name: 'Upay', fee: '৳7', limits: '৳50 – ৳25,000' },
];
