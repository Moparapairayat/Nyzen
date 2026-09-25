import type { Metadata } from 'next';
import Link from 'next/link';
import { DocPage } from '../components/DocPage';
import { COMPANY } from '../lib/company';

export const metadata: Metadata = {
  title: 'Legal',
  description: 'Every NyZen policy and agreement: terms, privacy, fees, cards, partners, complaints.',
  alternates: { canonical: '/legal' },
};

const DOCUMENTS = [
  { href: '/terms', title: 'Terms of Service', text: 'The agreement between you and NyZen.' },
  { href: '/privacy', title: 'Privacy Policy', text: 'What we collect, why, and your choices.' },
  { href: '/fees', title: 'Fees', text: 'Every price, in one place.' },
  { href: '/legal/card-terms', title: 'Card terms', text: 'Using a NyZen virtual card.' },
  { href: '/legal/licensing', title: 'Licensing and partners', text: 'Who holds and moves your money.' },
  { href: '/legal/kyc-aml', title: 'Identity checks', text: 'Why we verify you and what we keep.' },
  { href: '/legal/complaints', title: 'Complaints', text: 'How to complain and how long we take.' },
  { href: '/referral-terms', title: 'Waitlist and referrals', text: 'How invites move you up the line.' },
  { href: '/delete-account', title: 'Close your account', text: 'In the app, or here on the web.' },
];

export default function LegalIndexPage() {
  return (
    <DocPage
      eyebrow="Legal"
      title="Legal"
      intro={<p>The documents that set out how NyZen works for you, written to be read.</p>}
    >
      <div className="doc-cards">
        {DOCUMENTS.map((doc) => (
          <Link key={doc.href} className="doc-card" href={doc.href}>
            <b>{doc.title}</b>
            <span>{doc.text}</span>
          </Link>
        ))}
      </div>
      <p>
        {COMPANY.legalName}
        {COMPANY.registration ? ` · ${COMPANY.registration}` : ''} · {COMPANY.address}
      </p>
    </DocPage>
  );
}
