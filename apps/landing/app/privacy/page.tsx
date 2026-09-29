import type { Metadata } from 'next';
import Link from 'next/link';
import { DocNote, DocPage, DocTable } from '../components/DocPage';
import { COMPANY, PARTNERS, UPDATED } from '../lib/company';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description: 'What NyZen collects, why, who it is shared with, how long it is kept, and the choices you have.',
  alternates: { canonical: '/privacy' },
};

const E = COMPANY.emails;

export default function PrivacyPage() {
  return (
    <DocPage
      eyebrow="Legal"
      title="Privacy Policy"
      back={{ href: '/legal', label: 'All legal documents' }}
      updated={UPDATED.privacy}
      intro={
        <p>
          We handle your money and your identity, so we collect only what the service needs, never sell it, and tell
          you here exactly what happens to it.
        </p>
      }
      sections={[
        {
          id: 'who',
          title: 'Who we are',
          body: (
            <>
              <p>
                NyZen is operated by <strong>{COMPANY.legalName}</strong>, {COMPANY.address}. We decide how your
                personal data is used in the NyZen app and on {COMPANY.site.replace(/^https?:\/\//, '')}, so we are
                responsible for it.
              </p>
              <p>
                Questions about your data go to <a href={`mailto:${E.privacy}`}>{E.privacy}</a>.
              </p>
            </>
          ),
        },
        {
          id: 'collect',
          title: 'What we collect',
          body: (
            <>
              <h3>What you give us</h3>
              <ul>
                <li>
                  <strong>Account:</strong> your name, email, phone number, country, date of birth, username and
                  address. Your password and transaction PIN are stored only as one-way hashes; we cannot read them.
                </li>
                <li>
                  <strong>Identity checks:</strong> a photo of your ID document and a selfie, taken by our
                  verification partner, and the result of the checks.
                </li>
                <li>
                  <strong>Payments:</strong> the people, banks, mobile wallets and billers you pay, and the details
                  needed to reach them.
                </li>
                <li>
                  <strong>Support:</strong> what you write to us and any files you attach.
                </li>
              </ul>
              <h3>What we record as you use NyZen</h3>
              <ul>
                <li>Every transaction: amounts, currencies, times, references and status.</li>
                <li>Sign-in and security events, such as new sign-ins and PIN changes.</li>
                <li>The device token that lets us send you notifications, and basic device information.</li>
              </ul>
              <h3>What stays on your phone</h3>
              <p>
                If you let the app read your contacts, it does so only on your phone to help you pick someone to pay.
                We do not upload your address book, and we do not use your location: your country is suggested from your
                SIM card, your phone&apos;s region setting and the country your connection comes from.
              </p>
              <DocNote title="What we never collect">
                <p>
                  Your bank or mobile wallet passwords and PINs (bKash keeps those), or anything from other apps on your
                  phone.
                </p>
              </DocNote>
            </>
          ),
        },
        {
          id: 'why',
          title: 'Why we use it',
          body: (
            <DocTable
              head={['Purpose', 'What it involves', 'Legal basis']}
              rows={[
                ['Running your account', 'Holding balances, moving money, statements, receipts', 'Our contract with you'],
                ['Knowing who you are', 'Identity checks before cards, accounts and larger payments', 'Legal obligation'],
                ['Keeping money safe', 'Spotting fraud, unusual payments and account takeover', 'Legal obligation and legitimate interest'],
                ['Talking to you', 'Codes, receipts, security alerts and service messages', 'Our contract with you'],
                ['News and offers', 'Only if you turn marketing on; off with one tap', 'Your consent'],
                ['Improving NyZen', 'Understanding which features work, in aggregate', 'Legitimate interest'],
              ]}
            />
          ),
        },
        {
          id: 'share',
          title: 'Who we share it with',
          body: (
            <>
              <p>
                We share data only with the companies that help run the service, each for its own job and no more.
                They may not use it for anything else.
              </p>
              <DocTable head={['Partner', 'What they do', 'What they receive']} rows={PARTNERS.map((p) => [p.name, p.role, p.data])} />
              <p>
                We also share data when the law requires it: with regulators, law enforcement or courts, and with a
                recipient’s bank or wallet when you send money. <strong>We never sell your data</strong>, and we do not
                share it with advertisers.
              </p>
            </>
          ),
        },
        {
          id: 'transfers',
          title: 'Where your data goes',
          body: (
            <p>
              Some partners store data outside {COMPANY.jurisdiction}. When that happens we use contracts that require
              them to protect it to the standard of this policy, and we send only what their job needs.
            </p>
          ),
        },
        {
          id: 'keep',
          title: 'How long we keep it',
          body: (
            <>
              <ul>
                <li>
                  <strong>Transactions and identity records:</strong> for as long as anti-money-laundering law requires,
                  usually at least five years after your account closes, even if you ask us to delete them.
                </li>
                <li>
                  <strong>Everything else:</strong> while your account is open, and deleted or anonymised after it
                  closes, once any dispute or legal claim is settled.
                </li>
                <li>
                  <strong>One-time codes:</strong> minutes. <strong>Waitlist sign-ups:</strong> until launch, or until
                  you ask us to remove you.
                </li>
              </ul>
            </>
          ),
        },
        {
          id: 'rights',
          title: 'Your choices and rights',
          body: (
            <>
              <p>You can ask us to:</p>
              <ul>
                <li>give you a copy of the data we hold about you;</li>
                <li>correct anything that is wrong;</li>
                <li>delete your data, where the law lets us;</li>
                <li>stop or limit some uses, such as marketing;</li>
                <li>send your data to you in a form another service can read.</li>
              </ul>
              <p>
                Write to <a href={`mailto:${E.privacy}`}>{E.privacy}</a> from the email on your account. We answer
                within 30 days. To close your account and have your data deleted, see{' '}
                <Link href="/delete-account">Close your account</Link>.
              </p>
            </>
          ),
        },
        {
          id: 'security',
          title: 'How we protect it',
          body: (
            <ul>
              <li>Everything travels encrypted, and sensitive details are encrypted where they are stored.</li>
              <li>Every payment needs your PIN, and repeated wrong PINs lock it.</li>
              <li>Changing your password signs out your other devices.</li>
              <li>Only the people who need to see data for their work can, and their access is logged.</li>
            </ul>
          ),
        },
        {
          id: 'children',
          title: 'Children',
          body: <p>NyZen is for adults. We do not knowingly open accounts for anyone under 18.</p>,
        },
        {
          id: 'changes',
          title: 'Changes to this policy',
          body: (
            <p>
              When we change this policy we update the date at the top. If a change matters to how we use your data, we
              tell you in the app or by email before it takes effect.
            </p>
          ),
        },
        {
          id: 'contact',
          title: 'Contact and complaints',
          body: (
            <p>
              Write to <a href={`mailto:${E.privacy}`}>{E.privacy}</a>. If you are not happy with our answer, see{' '}
              <Link href="/legal/complaints">Complaints</Link>; you can also complain to your data protection authority.
            </p>
          ),
        },
      ]}
    />
  );
}
