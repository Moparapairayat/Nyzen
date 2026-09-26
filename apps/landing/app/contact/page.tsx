import type { Metadata } from 'next';
import Link from 'next/link';
import { DocNote, DocPage, DocTable } from '../components/DocPage';
import { COMPANY } from '../lib/company';
import { CONTACT_TOPICS, type ContactTopic } from '../lib/contact';
import { ContactForm } from './ContactForm';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Talk to a person at NyZen: send a message, or write to the right team directly.',
  alternates: { canonical: '/contact' },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const E = COMPANY.emails;

export default async function ContactPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const asked = typeof params.topic === 'string' ? params.topic : '';
  const topic = CONTACT_TOPICS.some((item) => item.code === asked) ? (asked as ContactTopic) : 'general';

  return (
    <DocPage
      eyebrow="Contact"
      title="Talk to a real person"
      intro={<p>Questions before you join, help with your account, or an idea to build together. We read everything.</p>}
      sections={[
        {
          id: 'message',
          title: 'Send us a message',
          body: (
            <>
              <ContactForm initialTopic={topic} />
              <p>
                Already a member? <strong>Help &amp; support in the app</strong> is the fastest way: we know it’s you,
                so we can look at your account straight away.
              </p>
            </>
          ),
        },
        {
          id: 'teams',
          title: 'Write to the right team',
          body: (
            <DocTable
              head={['For', 'Email']}
              rows={[
                ['General questions', <a key="h" href={`mailto:${E.hello}`}>{E.hello}</a>],
                ['Help with your account', <a key="s" href={`mailto:${E.support}`}>{E.support}</a>],
                ['Your data and privacy', <a key="p" href={`mailto:${E.privacy}`}>{E.privacy}</a>],
                ['Complaints', <a key="c" href={`mailto:${E.complaints}`}>{E.complaints}</a>],
                ['Reporting a security issue', <a key="x" href={`mailto:${E.security}`}>{E.security}</a>],
              ]}
            />
          ),
        },
        {
          id: 'times',
          title: 'When we reply',
          body: (
            <ul>
              <li>Messages and email: within two business days, usually the same day.</li>
              <li>Complaints: we confirm within two business days; see <Link href="/legal/complaints">Complaints</Link> for the rest.</li>
              <li>Security reports: within one business day. See <Link href="/security#report">Report a problem</Link>.</li>
            </ul>
          ),
        },
        {
          id: 'safe',
          title: 'Stay safe',
          body: (
            <DocNote tone="warn" title="We will never ask for these">
              <p>
                Your password, PIN, one-time codes or full card number. Not by email, phone or chat. Anyone who asks is
                not NyZen: don’t answer, and tell us at <a href={`mailto:${E.security}`}>{E.security}</a>.
              </p>
            </DocNote>
          ),
        },
        {
          id: 'company',
          title: 'Company',
          body: (
            <p>
              {COMPANY.legalName}
              {COMPANY.registration ? ` · ${COMPANY.registration}` : ''}
              <br />
              {COMPANY.address}
            </p>
          ),
        },
      ]}
    />
  );
}
