import { demoLandTaxLogo } from '../media/demoBillerLogos';

// Demo only: biller logos load straight from their public artwork, because the demo
// never reaches our own server. The real API serves our own copies from public/billers.
export const DEMO_BILLER_LOGOS: Record<string, string> = {
  dpdc: 'https://play-lh.googleusercontent.com/_THi7mGGin47MA_xQYI-0GZTpbsDZs5fylSf3CNl7QEYYIKtE8ffCj-sqc-6utGsgvDO8oKhndlYke_sFsXKhA=w512-h512-rw',
  desco:
    'https://play-lh.googleusercontent.com/IAcoKP_YuKSOD9Z-ML8-XrqkVsctEAN4fq0HdHzV8wg00xtniQPrnZYZ6wSnchk8CpfcNMHQe0C2M3t0c-DG=w512-h512-rw',
  nesco:
    'https://play-lh.googleusercontent.com/WKIY_TOLwUoj3hM1Zo0pgStXnbFipvNioL5JYQc5NW1PWubYaYP2YKSLqOzy0-4ny6EZ3WOFD913CjM7a-8UiZk=w512-h512-rw',
  breb: 'https://images.seeklogo.com/logo-png/36/1/palli-bidyut-board-logo-png_seeklogo-369105.png',
  titas: 'https://upload.wikimedia.org/wikipedia/en/6/61/Titas_Gas_logo.png',
  dhaka_wasa: 'https://consumer-portal.dhakawasa.org/images/wasa_logo.jpg',
  land_tax: demoLandTaxLogo,
};

export const withDemoLogos = (billers: Record<string, Record<string, unknown>[]>) =>
  Object.fromEntries(
    Object.entries(billers).map(([category, rows]) => [
      category,
      rows.map((row) => ({ ...row, logo_url: DEMO_BILLER_LOGOS[String(row.id)] ?? null })),
    ]),
  );

export type DemoSavedBiller = {
  id: number;
  category: string;
  biller_id: string;
  biller_name: string;
  account_number: string;
  customer_name: string | null;
  last_amount: number;
  last_paid_at: string;
};

// A few saved billers to start with, like an account that has paid bills before.
export const demoSavedBillers: DemoSavedBiller[] = [
  {
    id: 1,
    category: 'electricity',
    biller_id: 'dpdc',
    biller_name: 'DPDC',
    account_number: '0148374521',
    customer_name: null,
    last_amount: 1850,
    last_paid_at: new Date(Date.now() - 3 * 86400000).toISOString(),
  },
  {
    id: 2,
    category: 'internet',
    biller_id: 'link3',
    biller_name: 'Link3',
    account_number: 'L3-770082',
    customer_name: 'Mopara Pair Ayat',
    last_amount: 1500,
    last_paid_at: new Date(Date.now() - 9 * 86400000).toISOString(),
  },
  {
    id: 3,
    category: 'gas',
    biller_id: 'titas',
    biller_name: 'Titas Gas',
    account_number: '2201907730',
    customer_name: 'Mopara Pair Ayat',
    last_amount: 1080,
    last_paid_at: new Date(Date.now() - 21 * 86400000).toISOString(),
  },
];

export const serializeSavedBillers = () =>
  [...demoSavedBillers]
    .sort((a, b) => b.last_paid_at.localeCompare(a.last_paid_at))
    .map((row) => ({ ...row, account_last4: row.account_number.slice(-4), nickname: null }));
