import type { Metadata } from 'next';
import Link from 'next/link';
import { DocPage } from '../../components/DocPage';
import { UPDATED } from '../../lib/company';

export const metadata: Metadata = {
  title: 'Identity checks',
  description: 'Why NyZen verifies who you are, how the check works, and how long the records are kept.',
  alternates: { canonical: '/legal/kyc-aml' },
};

export default function KycAmlPage() {
  return (
    <DocPage
      eyebrow="Legal"
      title="Identity checks"
      back={{ href: '/legal', label: 'All legal documents' }}
      updated={UPDATED.kycAml}
      intro={
        <p>
          Every money service has to know who its customers are. It keeps criminals out and keeps your account yours.
        </p>
      }
      sections={[
        {
          id: 'why',
          title: 'Why we check',
          body: (
            <p>
              Anti-money-laundering and counter-terrorist-financing law requires us to verify who you are before you can
              use cards, account details and larger payments, and to watch for payments that don’t fit. The same checks
              make it much harder for someone to open an account in your name.
            </p>
          ),
        },
        {
          id: 'how',
          title: 'How it works',
          body: (
            <ol>
              <li>In the app, you photograph your ID document: passport, national ID card or driving licence.</li>
              <li>You take a short selfie, so we know the person holding the ID is you.</li>
              <li>
                Our verification partner, Didit, checks that the document is genuine and that the faces match. Most
                checks finish in minutes.
              </li>
            </ol>
          ),
        },
        {
          id: 'more',
          title: 'When we ask for more',
          body: (
            <p>
              Sometimes the law requires us to ask where your money comes from or what a payment is for, especially for
              larger or unusual amounts. We may pause a payment until we have the answer. We ask only for what we need.
            </p>
          ),
        },
        {
          id: 'records',
          title: 'What we keep',
          body: (
            <p>
              We keep the results of your checks and your transaction records for as long as the law requires, usually
              at least five years after your account closes. See the <Link href="/privacy#keep">Privacy Policy</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
