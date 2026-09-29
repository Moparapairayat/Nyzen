import { API, SITE } from './waitlist';

/**
 * Who NyZen is, in one place, for every legal and help page. The registered details come from
 * the environment so they are set once, where the company's records are, and not guessed here.
 * Until they are set, the pages say plainly that the detail is being registered.
 */
const env = (value: string | undefined, fallback: string) => (value && value.trim() ? value.trim() : fallback);

export const COMPANY = {
  brand: 'NyZen',
  legalName: env(process.env.NEXT_PUBLIC_COMPANY_LEGAL_NAME, 'NyZen (company registration in progress)'),
  address: env(process.env.NEXT_PUBLIC_COMPANY_ADDRESS, 'Registered address to be published before launch'),
  registration: env(process.env.NEXT_PUBLIC_COMPANY_REGISTRATION, ''),
  jurisdiction: env(process.env.NEXT_PUBLIC_COMPANY_JURISDICTION, 'Bangladesh'),
  site: SITE,
  api: API,
  emails: {
    hello: 'hello@nyzen.one',
    support: 'support@nyzen.one',
    privacy: 'privacy@nyzen.one',
    complaints: 'complaints@nyzen.one',
    security: 'security@nyzen.one',
  },
};

/** When each document last changed. Bump the date with every change to the text. */
export const UPDATED = {
  privacy: '2026-09-28',
  terms: '2026-09-25',
  fees: '2026-09-25',
  licensing: '2026-09-28',
  cardTerms: '2026-09-25',
  complaints: '2026-09-25',
  kycAml: '2026-09-25',
  referral: '2026-09-25',
  deletion: '2026-09-25',
};

/**
 * The companies NyZen works with to run the service, and what each one does. Listed on the
 * privacy and licensing pages; the list is the code's own integrations, nothing more.
 */
export const PARTNERS = [
  { name: 'Didit', role: 'Identity verification (ID document and selfie checks)', data: 'Your ID document, a selfie and the checks on them' },
  { name: 'Strowallet', role: 'Issuing and running virtual Visa and Mastercard cards', data: 'Your name, card activity and the details a card needs' },
  { name: 'bKash', role: 'Adding money from bKash', data: 'The payment you make and its reference' },
  { name: 'Dodo Payments', role: 'Adding money by card', data: 'The payment you make and its reference; your card number stays with them' },
  { name: 'Reloadly', role: 'Mobile top-ups', data: 'The number you top up and the amount' },
  { name: 'currencyapi', role: 'Exchange rates', data: 'No personal data' },
  { name: 'Resend', role: 'Sending email (codes, receipts, statements)', data: 'Your email address and the message' },
  { name: 'OneSignal', role: 'Sending push notifications', data: 'A device token and the notification' },
  { name: 'WhatsApp', role: 'Sending the code that confirms your mobile number', data: 'Your mobile number and the code' },
  { name: 'Google and Apple', role: 'Signing in with Google or Apple, if you choose to', data: 'Your name and email address from that account' },
  { name: 'Circle', role: 'Holding and moving USDC for the crypto features', data: 'Your crypto wallet and its transactions' },
  { name: 'Binance', role: 'Receiving crypto deposits', data: 'The deposit and its reference' },
] as const;

export const formatDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
