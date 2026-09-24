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

const DESCRIPTION =
  'Send, spend, convert and get paid from one calm app. Four currencies, virtual cards you control, and your own account details.';

export const metadata: Metadata = {
  title: 'NyZen — Your money, in motion',
  description: DESCRIPTION,
  metadataBase: new URL(SITE),
  openGraph: {
    title: 'NyZen — Your money, in motion',
    description: DESCRIPTION,
    type: 'website',
    images: [{ url: '/og', width: 1200, height: 630 }],
  },
  twitter: { card: 'summary_large_image', images: ['/og'] },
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

