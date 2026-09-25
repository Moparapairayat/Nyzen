import type { Metadata } from 'next';
import Link from 'next/link';
import { DocNote, DocPage } from '../../components/DocPage';
import { COMPANY, UPDATED } from '../../lib/company';
import { CARD } from '../../lib/fees';

export const metadata: Metadata = {
  title: 'Card terms',
  description: 'The terms for NyZen virtual Visa and Mastercard cards: ordering, spending, limits, disputes and cancelling.',
  alternates: { canonical: '/legal/card-terms' },
};

export default function CardTermsPage() {
  return (
    <DocPage
      eyebrow="Legal"
      title="Card terms"
      back={{ href: '/legal', label: 'All legal documents' }}
      updated={UPDATED.cardTerms}
      intro={<p>How your NyZen virtual card works. These terms add to the Terms of Service.</p>}
      sections={[
        {
          id: 'card',
          title: 'Your card',
          body: (
            <ul>
              <li>
                A NyZen card is a prepaid virtual Visa or Mastercard, issued through our card partner, Strowallet. You
                can spend only what you have put on it.
              </li>
              <li>You need a verified identity to order one. The card is for you alone.</li>
              <li>
                Ordering costs ${CARD.issueFee} once, and the first ${CARD.firstTopUp} you put on it stays on it as your
                money. See the <Link href="/fees#cards">fees</Link>.
              </li>
            </ul>
          ),
        },
        {
          id: 'using',
          title: 'Using it',
          body: (
            <>
              <ul>
                <li>Top it up from your USD balance and withdraw back to it at any time, free.</li>
                <li>You can freeze it, switch online payments off, and set daily and monthly caps in the app.</li>
                <li>A payment the card cannot cover is declined; the app tells you why when the card network says.</li>
              </ul>
              <DocNote tone="warn" title="Caps are a warning">
                <p>
                  Your spending caps send you an alert when you pass them. The card network cannot hold a payment at
                  NyZen’s caps, so freeze the card if you need payments to stop.
                </p>
              </DocNote>
            </>
          ),
        },
        {
          id: 'safe',
          title: 'Keeping it safe',
          body: (
            <ul>
              <li>Never share the card number, expiry date or security code except to pay a merchant you trust.</li>
              <li>Freeze the card in the app straight away if you think someone else has its details.</li>
            </ul>
          ),
        },
        {
          id: 'disputes',
          title: 'A payment you don’t recognise',
          body: (
            <p>
              Freeze the card, then tell us within 13 months at{' '}
              <a href={`mailto:${COMPANY.emails.support}`}>{COMPANY.emails.support}</a> or through Help in the app. We
              will raise it with the card network and refund you where the rules allow.
            </p>
          ),
        },
        {
          id: 'ending',
          title: 'Cancelling',
          body: (
            <p>
              You can cancel the card in the app at any time; move its money back to your balance first. We may cancel
              or suspend a card if the law requires it or we suspect fraud, and we tell you unless the law forbids it.
            </p>
          ),
        },
      ]}
    />
  );
}
