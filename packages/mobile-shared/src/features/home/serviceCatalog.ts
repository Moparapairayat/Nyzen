// Every service the app offers: the list the server sends (or these fallbacks), how they group,
// and the everyday words people search them by.

export type ServiceItem = {
  label: string;
  icon: string;
  screen: string;
  /** Set by the admin panel: live, soon (shown, doesn't open yet) or new. */
  state?: 'live' | 'soon' | 'new';
};

// Money movement that is not on the header, then every service.
const fallbackQuickActions: ServiceItem[] = [
  { label: 'Add Money', icon: 'add-circle-outline', screen: 'AddMoneyScreen' },
  { label: 'Send Money', icon: 'send', screen: 'SendMoneyScreen' },
  { label: 'Payment', icon: 'card-outline', screen: 'PaymentScreen' },
  { label: 'Request', icon: 'hand-right-outline', screen: 'RequestMoneyScreen' },
];

const fallbackServices: ServiceItem[] = [
  { label: 'Card', icon: 'card-outline', screen: 'VirtualCardsScreen' },
  { label: 'Airtime', icon: 'phone-portrait-outline', screen: 'AirtimeRechargeScreen' },
  { label: 'Bank Account', icon: 'business-outline', screen: 'BankAccountListScreen' },
  { label: 'Bank Transfer', icon: 'swap-horizontal-outline', screen: 'BankTransferScreen' },
  { label: 'Bill Pay', icon: 'receipt-outline', screen: 'BillPayScreen' },
  { label: 'Loan', icon: 'cash-outline', screen: 'LoanScreen' },
  { label: 'Investment', icon: 'trending-up-outline', screen: 'InvestmentScreen' },
  { label: 'Microfinance', icon: 'wallet-outline', screen: 'MicroFinanceScreen' },
  { label: 'Savings', icon: 'save-outline', screen: 'SavingsScreen' },
  { label: 'MFS', icon: 'phone-portrait-outline', screen: 'MfsScreen' },
  { label: 'Donation', icon: 'heart-outline', screen: 'DonationScreen' },
  { label: 'Gift Card', icon: 'gift-outline', screen: 'GiftScreen' },
];

const extraServices: ServiceItem[] = [
  { label: 'Convert', icon: 'swap-horizontal-outline', screen: 'ConvertScreen' },
  { label: 'Send USDT', icon: 'send', screen: 'UsdtSendScreen' },
  { label: 'Rewards', icon: 'trophy-outline', screen: 'RewardsScreen' },
  { label: 'My QR', icon: 'qr-code-outline', screen: 'MyQrCodeScreen' },
  { label: 'Payment links', icon: 'open-outline', screen: 'PaymentLinksScreen' },
  { label: 'Statement', icon: 'document-text-outline', screen: 'StatementScreen' },
];

// Features that are gone: an older server may still list them, but they're never shown.
const REMOVED_SCREENS = new Set(['CashOutScreen', 'RemittanceScreen']);

// Screens the server may still name that now live elsewhere in the app.
const MOVED_SCREENS: Record<string, string> = {
  BankAccountOpeningScreen: 'BankAccountListScreen',
  // Education fees are paid from Bill Pay.
  EducationFeeScreen: 'BillPayScreen',
};

function mapItems(source: unknown, fallback: ServiceItem[]): ServiceItem[] {
  if (!Array.isArray(source)) return fallback;
  const mapped = source
    .map((item: any) => ({
      label: String(item?.label ?? '').trim(),
      icon: String(item?.icon ?? '').trim() || 'grid-outline',
      screen: String(item?.screen ?? '').trim(),
      state: ['live', 'soon', 'new'].includes(String(item?.state)) ? (String(item.state) as ServiceItem['state']) : undefined,
    }))
    .map((item) => ({ ...item, screen: MOVED_SCREENS[item.screen] ?? item.screen }))
    .filter((item) => item.label !== '' && item.screen !== '' && !REMOVED_SCREENS.has(item.screen));
  return mapped.length ? mapped : fallback;
}

// A service whose screen is not where it should land from the services list. Cards opens the
// Cards tab with the cards you have; making a new card starts from there.
const SERVICE_ROUTES: Record<string, { screen: string; params?: Record<string, unknown>; label?: string }> = {
  VirtualCardsScreen: { screen: 'DashboardScreen', params: { tab: 'Cards' }, label: 'Cards' },
};

/** Where tapping a service goes. */
export function serviceRoute(screen: string): { screen: string; params?: Record<string, unknown> } {
  const route = SERVICE_ROUTES[screen];
  return route ? { screen: route.screen, params: { ...route.params, at: Date.now() } } : { screen };
}

/** All services from the dashboard reply, each screen once. */
export function buildServices(dashboard: any): ServiceItem[] {
  const seen = new Set<string>();
  return [
    ...mapItems(dashboard?.home?.quick_actions, fallbackQuickActions),
    ...mapItems(dashboard?.home?.services, fallbackServices),
    ...extraServices,
  ]
    .filter((item) => {
      if (seen.has(item.screen)) return false;
      seen.add(item.screen);
      return true;
    })
    .map((item) => ({ ...item, label: SERVICE_ROUTES[item.screen]?.label ?? item.label }));
}

export type ServiceGroupKey = 'money' | 'accounts' | 'bills' | 'grow' | 'rewards' | 'more';

export const SERVICE_GROUPS: Array<{ key: ServiceGroupKey; title: string; chip: string; tint: string }> = [
  { key: 'money', title: 'Move money', chip: 'Money', tint: '#007A6C' },
  { key: 'accounts', title: 'Accounts & cards', chip: 'Accounts', tint: '#2563EB' },
  { key: 'bills', title: 'Bills & top-up', chip: 'Bills', tint: '#D97706' },
  { key: 'grow', title: 'Save & grow', chip: 'Grow', tint: '#7C3AED' },
  { key: 'rewards', title: 'Rewards & giving', chip: 'Rewards', tint: '#DB2777' },
  { key: 'more', title: 'More', chip: 'More', tint: '#64748B' },
];

const GROUP_OF: Record<string, ServiceGroupKey> = {
  SendMoneyScreen: 'money',
  RequestMoneyScreen: 'money',
  PaymentScreen: 'money',
  AddMoneyScreen: 'money',
  ConvertScreen: 'money',
  UsdtSendScreen: 'money',
  PaymentLinksScreen: 'money',
  MyQrCodeScreen: 'money',
  VirtualCardsScreen: 'accounts',
  BankAccountListScreen: 'accounts',
  BankTransferScreen: 'accounts',
  StatementScreen: 'accounts',
  BillPayScreen: 'bills',
  AirtimeRechargeScreen: 'bills',
  MfsScreen: 'money',
  SavingsScreen: 'grow',
  InvestmentScreen: 'grow',
  LoanScreen: 'grow',
  MicroFinanceScreen: 'grow',
  RewardsScreen: 'rewards',
  GiftScreen: 'rewards',
  DonationScreen: 'rewards',
};

export const groupOfService = (screen: string): ServiceGroupKey => GROUP_OF[screen] ?? 'more';

// Everyday words people type for a service that its name doesn't contain.
const KEYWORDS: Record<string, string> = {
  SendMoneyScreen: 'transfer pay friend zentag',
  RequestMoneyScreen: 'ask collect owe',
  PaymentScreen: 'merchant shop store pay qr',
  AddMoneyScreen: 'top up deposit fund load',
  ConvertScreen: 'exchange fx currency dollar euro pound taka',
  UsdtSendScreen: 'crypto tether withdraw wallet address trc20 bep20 erc20 binance trust',
  PaymentLinksScreen: 'link invoice get paid',
  MyQrCodeScreen: 'receive scan code',
  VirtualCardsScreen: 'card visa mastercard virtual online shopping',
  BankAccountListScreen: 'account number iban routing get paid salary',
  BankTransferScreen: 'bank withdraw payout',
  StatementScreen: 'pdf report history',
  BillPayScreen: 'electricity gas water internet wifi utility rent education school tuition university college fees',
  AirtimeRechargeScreen: 'recharge top up mobile phone data flexiload',
  MfsScreen: 'bkash nagad rocket mobile wallet',
  SavingsScreen: 'save deposit goal dps',
  InvestmentScreen: 'invest stock fund returns',
  LoanScreen: 'borrow credit emi',
  MicroFinanceScreen: 'ngo small loan',
  RewardsScreen: 'points cashback',
  GiftScreen: 'gift voucher present',
  DonationScreen: 'charity zakat donate',
};

export const serviceMatches = (item: ServiceItem, query: string) =>
  `${item.label} ${KEYWORDS[item.screen] ?? ''}`.toLowerCase().includes(query);

// Services that keep their place in the list but aren't open yet: they show "Soon" and don't open.
export const COMING_SOON = new Set([
  'LoanScreen',
  'InvestmentScreen',
  'SavingsScreen',
  'MicroFinanceScreen',
  'DonationScreen',
  'GiftScreen',
]);

// Services shown with a "New" tag for a while after they arrive.
export const NEW_SERVICES = new Set(['PaymentLinksScreen', 'UsdtSendScreen']);

/**
 * Shown but not open yet: what the admin panel marks soon, and always the app's own list, whose
 * screens aren't built yet (marked live, they would open to nothing).
 */
export const isComingSoon = (item: ServiceItem) => COMING_SOON.has(item.screen) || item.state === 'soon';

/** Tagged "New": as the admin panel says, or the app's own list. */
export const isNewService = (item: ServiceItem) => (item.state ? item.state === 'new' : NEW_SERVICES.has(item.screen));
