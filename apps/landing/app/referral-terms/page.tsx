import type { Metadata } from 'next';
import { DocPage } from '../components/DocPage';
import { COMPANY, UPDATED } from '../lib/company';

export const metadata: Metadata = {
  title: 'Waitlist and referrals',
  description: 'How the NyZen waitlist works: your place, invites, founding members and their perk.',
  alternates: { canonical: '/referral-terms' },
};

export default function ReferralTermsPage() {
  return (
    <DocPage
      eyebrow="Legal"
      title="Waitlist and referrals"
      back={{ href: '/legal', label: 'All legal documents' }}
      updated={UPDATED.referral}
      intro={<p>How your place in line works, how invites move you up, and what founding members get.</p>}
      sections={[
        {
          id: 'place',
          title: 'Your place in line',
          body: (
            <p>
              When you join, you get a place in line and your own invite link. We open NyZen to people in the order of
              the line.
            </p>
          ),
        },
        {
          id: 'invites',
          title: 'Invites',
          body: (
            <ul>
              <li>Every friend who joins with your link moves you up 10 places. You can’t go above first.</li>
              <li>A friend counts once, the first time their email joins. Joining again with the same email changes nothing.</li>
              <li>Invites must reach real people who want NyZen. Made-up or repeated sign-ups are removed, and so is what they earned.</li>
            </ul>
          ),
        },
        {
          id: 'founding',
          title: 'Founding members',
          body: (
            <ul>
              <li>The first 1,000 people to join are founding members. This goes by when you joined, not your place in line.</li>
              <li>A founding member’s first NyZen virtual card is free: no issue fee. It needs an account in the founding member’s name with a verified identity.</li>
              <li>The perk is personal: it can’t be exchanged for cash or passed to someone else.</li>
            </ul>
          ),
        },
        {
          id: 'data',
          title: 'Your details',
          body: (
            <p>
              We use your email and name only to hold your place and tell you when NyZen opens. To leave the waitlist,
              write to <a href={`mailto:${COMPANY.emails.hello}`}>{COMPANY.emails.hello}</a>.
            </p>
          ),
        },
        {
          id: 'changes',
          title: 'Changes',
          body: (
            <p>
              We may change or end the invite programme before launch. Places and founding membership already earned
              stay yours.
            </p>
          ),
        },
      ]}
    />
  );
}
