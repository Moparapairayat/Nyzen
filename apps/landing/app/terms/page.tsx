import type { Metadata } from 'next';
import Link from 'next/link';
import { DocNote, DocPage } from '../components/DocPage';
import { COMPANY, UPDATED } from '../lib/company';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The agreement between you and NyZen: your account, payments, fees, safety, and what happens if something goes wrong.',
  alternates: { canonical: '/terms' },
};

const E = COMPANY.emails;

export default function TermsPage() {
  return (
    <DocPage
      eyebrow="Legal"
      title="Terms of Service"
      back={{ href: '/legal', label: 'All legal documents' }}
      updated={UPDATED.terms}
      intro={<p>The agreement between you and NyZen when you open an account and use the app. Plain words, no tricks.</p>}
      sections={[
        {
          id: 'agreement',
          title: 'This agreement',
          body: (
            <>
              <p>
                These terms are between you and <strong>{COMPANY.legalName}</strong> (“NyZen”, “we”). By opening an
                account you accept them, together with the <Link href="/privacy">Privacy Policy</Link>, the{' '}
                <Link href="/fees">fees</Link>, and, if you order a card, the <Link href="/legal/card-terms">card terms</Link>.
              </p>
              <DocNote title="In short">
                <p>
                  Keep your PIN and password to yourself, check a payment before you confirm it, and tell us quickly if
                  something looks wrong. We show every fee before you pay, keep your money separate from ours, and
                  answer complaints within the times set out below.
                </p>
              </DocNote>
            </>
          ),
        },
        {
          id: 'account',
          title: 'Your account',
          body: (
            <ul>
              <li>You must be 18 or over and open the account for yourself, with true details.</li>
              <li>One personal account per person. Business use needs our agreement.</li>
              <li>
                We verify your identity before some features, such as cards and account details. We may ask for more
                information at any time, as the law requires.
              </li>
              <li>Keep your details up to date in the app.</li>
            </ul>
          ),
        },
        {
          id: 'money',
          title: 'Your money',
          body: (
            <>
              <p>
                Your balance is money you have added or received, held for you by NyZen and our licensed partners (see{' '}
                <Link href="/legal/licensing">Licensing and partners</Link>). It is not a bank deposit and does not earn
                interest.
              </p>
              <p>
                Each currency is its own balance. Converting between them happens only when you ask, at the rate shown
                before you confirm.
              </p>
            </>
          ),
        },
        {
          id: 'payments',
          title: 'Sending and receiving',
          body: (
            <>
              <ul>
                <li>
                  Every payment needs your PIN. Once confirmed, a payment to another NyZen user arrives at once and
                  cannot be reversed by us, so check the name before you send.
                </li>
                <li>
                  Payments that leave NyZen, to a bank or mobile wallet, can be cancelled in the app while they are
                  still being checked. After that they are on their way.
                </li>
                <li>
                  If the recipient’s bank or wallet returns a payment, the full amount, fee included, comes back to your
                  balance.
                </li>
                <li>
                  We may pause or refuse a payment when the law requires, or when we reasonably suspect fraud, and we
                  tell you why unless the law forbids it.
                </li>
              </ul>
            </>
          ),
        },
        {
          id: 'fees',
          title: 'Fees and exchange rates',
          body: (
            <p>
              Our fees are listed on the <Link href="/fees">fees page</Link>, and every screen that costs something
              shows the exact amount before you confirm. Exchange rates move; the rate you see is the rate you get for as
              long as the quote is shown.
            </p>
          ),
        },
        {
          id: 'safety',
          title: 'Keeping your account safe',
          body: (
            <>
              <ul>
                <li>Never share your password, PIN or one-time codes. NyZen staff will never ask for them.</li>
                <li>Lock your phone, and tell us straight away if it is lost or you think someone else has access.</li>
              </ul>
              <p>
                If money leaves your account without your permission, tell us within 13 months and we will refund it,
                unless you acted fraudulently or were grossly careless with your security details.
              </p>
            </>
          ),
        },
        {
          id: 'not-allowed',
          title: 'What you may not do',
          body: (
            <ul>
              <li>Use NyZen for anything illegal, including fraud, money laundering or funding terrorism.</li>
              <li>Receive money for goods or services we do not allow, such as gambling or weapons.</li>
              <li>Pretend to be someone else, or let someone else use your account.</li>
              <li>Try to break, overload or reverse-engineer the service.</li>
            </ul>
          ),
        },
        {
          id: 'closing',
          title: 'Closing your account',
          body: (
            <>
              <p>
                You can close your account at any time, in the app or at <Link href="/delete-account">Close your account</Link>.
                Move or withdraw your balance first; an account holding money, or with a payment on its way, cannot be
                closed.
              </p>
              <p>
                We may close your account with two months’ notice, or at once if you break these terms or the law
                requires it. Either way, any money that is yours is returned to you.
              </p>
            </>
          ),
        },
        {
          id: 'liability',
          title: 'If something goes wrong',
          body: (
            <p>
              We are responsible for our mistakes: if a payment is made wrongly because of us, we put it right. We are
              not responsible for losses we could not reasonably foresee, or for delays caused by banks, wallets or other
              services outside our control. Nothing here limits rights the law gives you that cannot be limited.
            </p>
          ),
        },
        {
          id: 'changes',
          title: 'Changes to these terms',
          body: (
            <p>
              We tell you at least two months before a change that affects you, in the app or by email. If you do not
              agree, you can close your account without charge before the change takes effect.
            </p>
          ),
        },
        {
          id: 'law',
          title: 'Complaints and the law',
          body: (
            <p>
              Tell us first: see <Link href="/legal/complaints">Complaints</Link> or write to{' '}
              <a href={`mailto:${E.support}`}>{E.support}</a>. These terms are governed by the laws of{' '}
              {COMPANY.jurisdiction}.
            </p>
          ),
        },
      ]}
    />
  );
}
