/*
 * Mobile wallets money can be sent to, by country. The server can send its own list; until it
 * does, this is the list the app uses. Figures like cash-out fees and limits are the wallets'
 * published consumer rates, used to show estimates; the server's quote is what's charged.
 */

/** How a wallet is addressed: a mobile number, or (in India) a UPI ID. */
export type WalletAddress = 'phone' | 'upi';

export type MobileWallet = {
  id: string;
  name: string;
  color: string;
  address: WalletAddress;
  /** Mobile-number prefixes that belong to this wallet's network, where it's tied to one. */
  prefixes?: string[];
  /** What the recipient pays to take cash out, as a share of the amount. */
  cashOutPercent?: number;
  /** The most one transfer can be, in the payout currency. */
  maxPerTransfer?: number;
  /** The wallet can tell us whose name the account is in. */
  nameCheck?: boolean;
};

export type WalletCorridor = {
  country: string;
  name: string;
  flag: string;
  currency: string;
  dialCode: string;
  /** A national number, without the country code or leading 0. */
  numberPattern: RegExp;
  numberExample: string;
  wallets: MobileWallet[];
  /** A government bonus on money received through official channels, as a share. */
  incentivePercent?: number;
  needsPurpose?: boolean;
  popular?: boolean;
};

export const WALLET_CORRIDORS: WalletCorridor[] = [
  {
    country: 'BD',
    name: 'Bangladesh',
    flag: '🇧🇩',
    currency: 'BDT',
    dialCode: '880',
    numberPattern: /^1[3-9]\d{8}$/,
    numberExample: '1712 345678',
    incentivePercent: 2.5,
    needsPurpose: true,
    popular: true,
    wallets: [
      {
        id: 'bkash',
        name: 'bKash',
        color: '#E2136E',
        address: 'phone',
        cashOutPercent: 1.85,
        maxPerTransfer: 30000,
        nameCheck: true,
      },
      {
        id: 'nagad',
        name: 'Nagad',
        color: '#F6921E',
        address: 'phone',
        cashOutPercent: 1.49,
        maxPerTransfer: 25000,
        nameCheck: true,
      },
      { id: 'rocket', name: 'Rocket', color: '#8C3494', address: 'phone', cashOutPercent: 1.8, maxPerTransfer: 25000 },
      { id: 'upay', name: 'Upay', color: '#1B4F9C', address: 'phone', cashOutPercent: 1.4, maxPerTransfer: 25000 },
    ],
  },
  {
    country: 'PK',
    name: 'Pakistan',
    flag: '🇵🇰',
    currency: 'PKR',
    dialCode: '92',
    numberPattern: /^3\d{9}$/,
    numberExample: '300 1234567',
    needsPurpose: true,
    popular: true,
    wallets: [
      {
        id: 'jazzcash',
        name: 'JazzCash',
        color: '#E4002B',
        address: 'phone',
        cashOutPercent: 2,
        maxPerTransfer: 100000,
        nameCheck: true,
      },
      {
        id: 'easypaisa',
        name: 'Easypaisa',
        color: '#1FB86E',
        address: 'phone',
        cashOutPercent: 2,
        maxPerTransfer: 100000,
        nameCheck: true,
      },
    ],
  },
  {
    country: 'IN',
    name: 'India',
    flag: '🇮🇳',
    currency: 'INR',
    dialCode: '91',
    numberPattern: /^[6-9]\d{9}$/,
    numberExample: '98765 43210',
    needsPurpose: true,
    popular: true,
    wallets: [
      { id: 'upi', name: 'UPI', color: '#097939', address: 'upi', maxPerTransfer: 100000, nameCheck: true },
      { id: 'paytm', name: 'Paytm', color: '#00BAF2', address: 'phone', maxPerTransfer: 100000 },
    ],
  },
  {
    country: 'NP',
    name: 'Nepal',
    flag: '🇳🇵',
    currency: 'NPR',
    dialCode: '977',
    numberPattern: /^9[678]\d{8}$/,
    numberExample: '98 1234 5678',
    needsPurpose: true,
    wallets: [
      { id: 'esewa', name: 'eSewa', color: '#60BB46', address: 'phone', maxPerTransfer: 100000, nameCheck: true },
      { id: 'khalti', name: 'Khalti', color: '#5C2D91', address: 'phone', maxPerTransfer: 100000, nameCheck: true },
    ],
  },
  {
    country: 'PH',
    name: 'Philippines',
    flag: '🇵🇭',
    currency: 'PHP',
    dialCode: '63',
    numberPattern: /^9\d{9}$/,
    numberExample: '917 123 4567',
    popular: true,
    wallets: [
      {
        id: 'gcash',
        name: 'GCash',
        color: '#007DFE',
        address: 'phone',
        cashOutPercent: 2,
        maxPerTransfer: 100000,
        nameCheck: true,
      },
      { id: 'maya', name: 'Maya', color: '#0A0A0A', address: 'phone', maxPerTransfer: 100000, nameCheck: true },
    ],
  },
  {
    country: 'ID',
    name: 'Indonesia',
    flag: '🇮🇩',
    currency: 'IDR',
    dialCode: '62',
    numberPattern: /^8\d{8,11}$/,
    numberExample: '812 3456 7890',
    wallets: [
      { id: 'dana', name: 'DANA', color: '#118EEA', address: 'phone', maxPerTransfer: 10000000, nameCheck: true },
      { id: 'ovo', name: 'OVO', color: '#4C3494', address: 'phone', maxPerTransfer: 10000000 },
      { id: 'gopay', name: 'GoPay', color: '#00AA13', address: 'phone', maxPerTransfer: 10000000 },
    ],
  },
  {
    country: 'KE',
    name: 'Kenya',
    flag: '🇰🇪',
    currency: 'KES',
    dialCode: '254',
    numberPattern: /^[17]\d{8}$/,
    numberExample: '712 345678',
    popular: true,
    wallets: [
      {
        id: 'mpesa',
        name: 'M-Pesa',
        color: '#4CAF50',
        address: 'phone',
        prefixes: [
          '70',
          '71',
          '72',
          '74',
          '757',
          '758',
          '759',
          '768',
          '769',
          '79',
          '110',
          '111',
          '112',
          '113',
          '114',
          '115',
        ],
        cashOutPercent: 1.5,
        maxPerTransfer: 250000,
        nameCheck: true,
      },
      {
        id: 'airtel_ke',
        name: 'Airtel Money',
        color: '#E40000',
        address: 'phone',
        prefixes: ['73', '750', '751', '752', '753', '754', '755', '756', '762', '78', '100', '101', '102'],
        maxPerTransfer: 150000,
      },
    ],
  },
  {
    country: 'TZ',
    name: 'Tanzania',
    flag: '🇹🇿',
    currency: 'TZS',
    dialCode: '255',
    numberPattern: /^[67]\d{8}$/,
    numberExample: '712 345 678',
    wallets: [
      {
        id: 'mpesa_tz',
        name: 'M-Pesa',
        color: '#4CAF50',
        address: 'phone',
        prefixes: ['74', '75', '76'],
        nameCheck: true,
      },
      { id: 'tigopesa', name: 'Tigo Pesa', color: '#00377B', address: 'phone', prefixes: ['65', '67', '71'] },
      { id: 'airtel_tz', name: 'Airtel Money', color: '#E40000', address: 'phone', prefixes: ['68', '69', '78'] },
    ],
  },
  {
    country: 'GH',
    name: 'Ghana',
    flag: '🇬🇭',
    currency: 'GHS',
    dialCode: '233',
    numberPattern: /^[235]\d{8}$/,
    numberExample: '24 123 4567',
    wallets: [
      {
        id: 'mtn_gh',
        name: 'MTN MoMo',
        color: '#FFCB05',
        address: 'phone',
        prefixes: ['24', '25', '53', '54', '55', '59'],
        nameCheck: true,
      },
      { id: 'telecel_gh', name: 'Telecel Cash', color: '#E60000', address: 'phone', prefixes: ['20', '50'] },
      { id: 'airteltigo_gh', name: 'AT Money', color: '#003DA5', address: 'phone', prefixes: ['26', '27', '56', '57'] },
    ],
  },
  {
    country: 'UG',
    name: 'Uganda',
    flag: '🇺🇬',
    currency: 'UGX',
    dialCode: '256',
    numberPattern: /^7\d{8}$/,
    numberExample: '772 123456',
    wallets: [
      {
        id: 'mtn_ug',
        name: 'MTN MoMo',
        color: '#FFCB05',
        address: 'phone',
        prefixes: ['76', '77', '78', '79'],
        nameCheck: true,
      },
      { id: 'airtel_ug', name: 'Airtel Money', color: '#E40000', address: 'phone', prefixes: ['70', '74', '75'] },
    ],
  },
  {
    country: 'SN',
    name: 'Senegal',
    flag: '🇸🇳',
    currency: 'XOF',
    dialCode: '221',
    numberPattern: /^7\d{8}$/,
    numberExample: '77 123 45 67',
    wallets: [
      { id: 'wave_sn', name: 'Wave', color: '#1DC8F2', address: 'phone', nameCheck: true },
      { id: 'orange_sn', name: 'Orange Money', color: '#FF7900', address: 'phone', prefixes: ['77', '78'] },
    ],
  },
];

/** A national number: digits only, without the country code or a leading 0. */
export function nationalNumber(value: string, dialCode: string) {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith(dialCode) && digits.length > dialCode.length + 6) digits = digits.slice(dialCode.length);
  return digits.replace(/^0+/, '');
}

/** "+880 1712 345678". */
export const fullNumber = (national: string, dialCode: string) => `+${dialCode} ${national}`;

/** "+880 17•• •••678". */
export function maskNumber(national: string, dialCode: string) {
  if (national.length < 6) return fullNumber(national, dialCode);
  return `+${dialCode} ${national.slice(0, 2)}•• •••${national.slice(-3)}`;
}

/** name@bank, as UPI IDs are written. */
export const isUpiId = (value: string) => /^[a-z0-9.\-_]{2,256}@[a-z][a-z0-9]{1,63}$/i.test(value.trim());

/** The wallet a number belongs to, where the country ties wallets to mobile networks. */
export function walletForNumber(corridor: WalletCorridor, national: string) {
  return corridor.wallets.find((wallet) => wallet.prefixes?.some((prefix) => national.startsWith(prefix))) ?? null;
}

export const walletCorridorFor = (country: string) => WALLET_CORRIDORS.find((item) => item.country === country) ?? null;

/** Where a stored wallet id lives. */
export function corridorOfWallet(walletId: string) {
  return WALLET_CORRIDORS.find((item) => item.wallets.some((wallet) => wallet.id === walletId)) ?? null;
}

export const MFS_PURPOSES = ['Family support', 'Education', 'Medical', 'Salary', 'Gift', 'Savings', 'Business payment'];
