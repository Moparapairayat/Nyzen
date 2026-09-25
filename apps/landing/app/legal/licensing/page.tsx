import type { Metadata } from 'next';
import Link from 'next/link';
import { DocNote, DocPage, DocTable } from '../../components/DocPage';
import { COMPANY, PARTNERS, UPDATED } from '../../lib/company';

export const metadata: Metadata = {
  title: 'Licensing and partners',
  description: 'Who holds and moves your money at NyZen, and the partners behind each service.',
  alternates: { canonical: '/legal/licensing' },
};

export default function LicensingPage() {
  return (
    <DocPage
      eyebrow="Legal"
      title="Licensing and partners"
      back={{ href: '/legal', label: 'All legal documents' }}
      updated={UPDATED.licensing}
      intro={<p>NyZen is an app. Licensed partners hold and move the money behind it. This page says who does what.</p>}
      sections={[
        {
          id: 'nyzen',
          title: 'NyZen',
          body: (
            <>
              <p>
                NyZen is operated by <strong>{COMPANY.legalName}</strong>
                {COMPANY.registration ? `, ${COMPANY.registration}` : ''}, {COMPANY.address}.
              </p>
              <DocNote tone="warn" title="Not a bank">
                <p>
                  NyZen is not a bank, and your balance is not a bank deposit. It is held for you with our licensed
                  partners, apart from NyZen’s own money, and it does not earn interest.
                </p>
              </DocNote>
            </>
          ),
        },
        {
          id: 'partners',
          title: 'Our partners',
          body: (
            <>
              <DocTable head={['Partner', 'What they do for NyZen']} rows={PARTNERS.map((partner) => [partner.name, partner.role])} />
              <p>
                Each partner is responsible for its own service and its own licences. What each of them receives about
                you is set out in the <Link href="/privacy#share">Privacy Policy</Link>.
              </p>
            </>
          ),
        },
        {
          id: 'safeguarding',
          title: 'How your money is kept',
          body: (
            <ul>
              <li>Customer money is kept apart from NyZen’s own money and is never used to run the company.</li>
              <li>Every movement is recorded twice, in and out, in a ledger that has to balance to the cent.</li>
              <li>Your balance and our records are reconciled with our partners’ records.</li>
            </ul>
          ),
        },
        {
          id: 'contact',
          title: 'Questions',
          body: (
            <p>
              Write to <a href={`mailto:${COMPANY.emails.hello}`}>{COMPANY.emails.hello}</a>.
            </p>
          ),
        },
      ]}
    />
  );
}
