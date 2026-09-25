import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Footer } from '../../components/Footer';
import { Header } from '../../components/Header';
import { API } from '../../lib/waitlist';

type Params = Promise<{ slug: string }>;

type PayLink = {
  slug: string;
  amount: number | null;
  currency: string;
  note: string;
  status: 'active' | 'paid' | 'expired' | 'inactive';
  expires_at: string | null;
  payee: { name: string; username: string | null };
};

const CLOSED: Record<string, string> = {
  paid: 'This link has already been paid.',
  expired: 'This link has expired.',
  inactive: 'This link was turned off by its owner.',
};

/** A payment link as a stranger sees it, straight from the server; nothing is cached. */
async function loadLink(slug: string): Promise<PayLink | null> {
  if (!/^[a-z0-9]{6,24}$/.test(slug)) return null;
  try {
    const response = await fetch(`${API}/public/pay-links/${slug}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    const data = await response.json();
    return (data?.payment_link ?? null) as PayLink | null;
  } catch {
    return null;
  }
}

const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
};

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const link = await loadLink(slug);
  const title = link ? `Pay ${link.payee.name}` : 'Payment link';
  const description = link
    ? `${link.payee.name} is asking you to pay${link.amount ? ` ${money(link.amount, link.currency)}` : ''}${link.note ? ` for ${link.note}` : ''}. Pay securely with NyZen.`
    : 'A NyZen payment link.';
  return {
    title,
    description,
    // Each link is someone's private request: shareable, never indexed.
    robots: { index: false, follow: false },
    openGraph: { title, description, url: `/pay/${slug}` },
  };
}

export default async function PayLinkPage({ params }: { params: Params }) {
  const { slug } = await params;
  const link = await loadLink(slug);
  if (!link) notFound();

  const open = link.status === 'active';
  const expires = link.expires_at
    ? new Date(link.expires_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : null;

  return (
    <>
      <Header />
      <div className="page-content">
        <header className="doc-hero" style={{ paddingBottom: 140 }}>
          <div className="container doc-hero-inner">
            <span className="eyebrow eyebrow-dark">Payment link</span>
            <h1 className="doc-title">{link.payee.name} is asking to be paid</h1>
          </div>
        </header>
        <main className="doc-body" style={{ paddingTop: 0 }}>
          <div className="container pay-shell" style={{ marginTop: -110 }}>
            <div className="pay-card">
              <p className="pay-who">
                {link.payee.name}
                {link.payee.username ? ` · @${link.payee.username}` : ''}
              </p>
              <p className="pay-amount">{link.amount ? money(link.amount, link.currency) : 'Any amount'}</p>
              {link.note ? <p className="pay-note">{link.note}</p> : null}
              <span className={`pay-status ${open ? '' : 'is-closed'}`}>
                {open ? (expires ? `Open until ${expires}` : 'Open') : CLOSED[link.status] ?? 'This link is closed.'}
              </span>

              {open ? (
                <div className="pay-actions">
                  <a className="btn btn-lg btn-dark" href={`nyzen://pay/${link.slug}`}>
                    Pay in the NyZen app
                  </a>
                  <Link className="btn btn-lg btn-outline" href="/#download">
                    Don’t have NyZen? Get the app
                  </Link>
                </div>
              ) : null}

              <p className="pay-fine">
                You pay from your NyZen balance and confirm with your PIN. NyZen never asks for your password or PIN
                outside the app.
              </p>
            </div>
          </div>
        </main>
      </div>
      <Footer />
    </>
  );
}
