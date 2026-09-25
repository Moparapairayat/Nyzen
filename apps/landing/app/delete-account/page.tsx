import type { Metadata } from 'next';
import Link from 'next/link';
import { DocNote, DocPage } from '../components/DocPage';
import { COMPANY, UPDATED } from '../lib/company';
import { CloseAccountForm } from './CloseAccountForm';

export const metadata: Metadata = {
  title: 'Close your account',
  description: 'How to close your NyZen account and have your data deleted, in the app or here on the web.',
  alternates: { canonical: '/delete-account' },
};

export default function DeleteAccountPage() {
  return (
    <DocPage
      eyebrow="Your account"
      title="Close your account"
      updated={UPDATED.deletion}
      intro={<p>You can close your NyZen account at any time, in the app or right here.</p>}
      sections={[
        {
          id: 'before',
          title: 'Before you close',
          body: (
            <DocNote tone="warn" title="Empty your balance first">
              <p>
                An account holding money, or with a transfer still on its way, can’t be closed: the money would have
                nowhere to go. Send it, withdraw it or move it to your bank, and wait for any transfer to arrive.
              </p>
            </DocNote>
          ),
        },
        {
          id: 'app',
          title: 'In the app',
          body: (
            <ol>
              <li>Open NyZen and go to Profile &amp; settings.</li>
              <li>Tap Close account.</li>
              <li>Confirm with your PIN.</li>
            </ol>
          ),
        },
        {
          id: 'web',
          title: 'On the web',
          body: (
            <>
              <p>No phone to hand? Enter your account’s email. We send it a code, and the code closes the account.</p>
              <CloseAccountForm />
            </>
          ),
        },
        {
          id: 'after',
          title: 'What happens to your data',
          body: (
            <>
              <ul>
                <li>You are signed out of every device at once, and the account can no longer be used.</li>
                <li>
                  Your profile, preferences and other personal data are deleted once any open matter is settled.
                </li>
                <li>
                  Transaction and identity records are kept for as long as anti-money-laundering law requires, usually
                  five years, then deleted.
                </li>
              </ul>
              <p>
                More in the <Link href="/privacy#keep">Privacy Policy</Link>. Questions:{' '}
                <a href={`mailto:${COMPANY.emails.privacy}`}>{COMPANY.emails.privacy}</a>.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
