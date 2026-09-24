import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import { SITE } from './lib/waitlist';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-sans',
  display: 'swap',
});

const TITLE = 'NyZen — Multi-currency wallet, virtual cards & global payments';
const DESCRIPTION =
  'Hold USD, EUR, GBP and BDT in one app. Get paid from abroad with your own account details, send money in seconds and spend online with virtual Visa and Mastercard cards. Join the NyZen waitlist.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: TITLE, template: '%s · NyZen' },
  description: DESCRIPTION,
  applicationName: 'NyZen',
  category: 'finance',
  keywords: [
    'NyZen',
    'multi-currency wallet',
    'virtual card',
    'virtual Visa card',
    'virtual Mastercard',
    'receive USD in Bangladesh',
    'freelancer payments',
    'USD account',
    'GBP account',
    'send money',
    'currency exchange',
    'digital wallet Bangladesh',
  ],
  alternates: { canonical: '/' },
  robots: { index: true, follow: true, googleBot: { index: true, follow: true, 'max-image-preview': 'large' } },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'NyZen',
    locale: 'en_US',
    title: TITLE,
    description: DESCRIPTION,
    images: [{ url: '/og', width: 1200, height: 630, alt: 'NyZen card and app' }],
  },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION, images: ['/og'] },
  verification: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION
    ? { google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION }
    : undefined,
};

/** Phone browsers tint their bars to match the page. */
export const viewport: Viewport = {
  themeColor: '#021A17',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <body className={plusJakarta.className}>{children}</body>
    </html>
  );
}
