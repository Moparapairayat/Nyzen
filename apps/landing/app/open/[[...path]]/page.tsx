import type { Metadata } from 'next';
import Link from 'next/link';
import { Footer } from '../../components/Footer';
import { Header } from '../../components/Header';
import { OpenInApp } from './OpenInApp';

type Params = Promise<{ path?: string[] }>;

// The places a NyZen email can point to, by the first part of the address.
const PLACES: Record<string, string> = {
  home: 'your account',
  cards: 'your cards',
  'account-details': 'your account details',
  transactions: 'this payment',
  requests: 'your requests',
  statements: 'your statements',
  security: 'your security settings',
  privacy: 'your privacy settings',
  verify: 'verification',
};

export const metadata: Metadata = {
  title: 'Open in NyZen',
  description: 'Open this in the NyZen app.',
  // Links from emails, one per person: never indexed.
  robots: { index: false, follow: false },
};

/**
 * Where the buttons in NyZen emails land. On a phone with the app, the app opens at the right
 * screen; anywhere else, this page offers to open it or to get it.
 */
export default async function OpenPage({ params }: { params: Params }) {
  const { path = [] } = await params;
  const parts = path.map((part) => part.replace(/[^A-Za-z0-9_@-]/g, '')).filter(Boolean).slice(0, 3);
  const place = PLACES[parts[0] ?? 'home'] ?? 'your account';
  const deepLink = `nyzen://open/${parts.join('/') || 'home'}`;

  return (
    <>
      <Header />
      <div className="page-content">
        <header className="doc-hero" style={{ paddingBottom: 140 }}>
          <div className="container doc-hero-inner">
            <span className="eyebrow eyebrow-dark">NyZen app</span>
            <h1 className="doc-title">Open {place} in NyZen</h1>
          </div>
        </header>
        <main className="doc-body" style={{ paddingTop: 0 }}>
          <div className="container pay-shell" style={{ marginTop: -110 }}>
            <div className="pay-card">
              <p className="pay-note">
                This opens in the NyZen app on your phone. If nothing happens, tap the button below.
              </p>
              <div className="pay-actions">
                <OpenInApp href={deepLink} />
                <Link className="btn btn-lg btn-outline" href="/#download">
                  Don’t have NyZen? Get the app
                </Link>
              </div>
              <p className="pay-fine">
                NyZen never asks for your password, PIN or codes outside the app, by email, phone or chat.
              </p>
            </div>
          </div>
        </main>
      </div>
      <Footer />
    </>
  );
}
