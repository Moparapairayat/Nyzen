/*
 * Mobile wallets money can be sent to: in Bangladesh only. The server can send its own list; until it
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
