import type { Metadata } from 'next';
import Link from 'next/link';
import { DocNote, DocPage } from '../components/DocPage';
import { COMPANY } from '../lib/company';

export const metadata: Metadata = {
  title: 'Security',
  description: 'How NyZen keeps your money, your account and your data safe, what you can do, and how to report a problem.',
  alternates: { canonical: '/security' },
};

const E = COMPANY.emails;

export default function SecurityPage() {
  return (
    <DocPage
      eyebrow="Security"
      title="How we keep your money safe"
      intro={
        <p>
          Every payment asks for you, every card answers to you, and every movement of money is recorded twice. Here is
          what that means in practice.
        </p>
      }
      sections={[
        {
          id: 'account',
          title: 'Your account',
          body: (
            <ul>
              <li>
                <strong>Every payment needs your PIN.</strong> Five wrong tries lock it for 15 minutes, wherever they came
                from.
              </li>
              <li>
                <strong>Fingerprint login belongs to one phone.</strong> The phone keeps a key locked behind your
                fingerprint. If someone adds a new fingerprint to the phone, the key stops working.
              </li>
              <li>
                <strong>Changing your password signs everyone else out.</strong> A reset signs out every phone, and turns
                fingerprint login off everywhere.
              </li>
              <li>
                <strong>Guessing gets nowhere.</strong> Sign-in codes give up after five wrong tries, and sign-in attempts
                are limited per account and per connection.
              </li>
              <li>
                <strong>You hear about new sign-ins</strong>, and whenever fingerprint login is turned on for a phone.
              </li>
            </ul>
          ),
        },
        {
          id: 'money',
          title: 'Your money',
          body: (
            <ul>
              <li>
                <strong>Two-sided records.</strong> Every movement is written as money out of one place and into
                another, and the books must balance to the cent. A balance can’t appear from nowhere.
              </li>
              <li>
                <strong>Paid once.</strong> A top-up reported twice, by a payment provider and by the app at the same
                moment, is still credited once.
              </li>
              <li>
                <strong>Held apart.</strong> Customer money is kept separate from NyZen’s own. See{' '}
                <Link href="/legal/licensing">Licensing and partners</Link>.
              </li>
              <li>
                <strong>Transfers you can stop.</strong> A transfer to a bank or mobile wallet can be cancelled while it
                is still being checked, and the whole amount comes back.
              </li>
            </ul>
          ),
        },
        {
          id: 'cards',
          title: 'Your cards',
          body: (
            <ul>
              <li>Card numbers and the security code show only when you ask, and hide again a minute later.</li>
              <li>Freeze a card in one tap, switch online payments off, and get alerts when spending passes your caps.</li>
              <li>Lost it? Freeze it, move the balance back, then cancel it and order a new number.</li>
            </ul>
          ),
        },
        {
          id: 'data',
          title: 'Your data',
          body: (
            <ul>
              <li>Passwords and PINs are stored only as one-way hashes. Nobody at NyZen can read them.</li>
              <li>Account numbers you pay are encrypted where they are stored.</li>
              <li>Identity checks are done by our verification partner, and access to them is logged.</li>
              <li>
                Every statement carries a seal only NyZen can make; anyone can check one at{' '}
                <Link href="/verify/statement">Verify a statement</Link>.
              </li>
              <li>
                More in the <Link href="/privacy">Privacy Policy</Link>.
              </li>
            </ul>
          ),
        },
        {
          id: 'you',
          title: 'What you can do',
          body: (
            <>
              <DocNote tone="warn" title="NyZen will never ask for">
                <p>Your password, PIN, one-time codes or full card number. Not by email, phone, SMS or chat.</p>
              </DocNote>
              <ul>
                <li>Use a password you don’t use anywhere else, and a PIN that isn’t your birthday.</li>
                <li>Keep your phone locked, and turn on fingerprint login.</li>
                <li>Check the name before you send; a payment to another NyZen user arrives at once.</li>
                <li>
                  Something wrong? Change your password (it signs everyone else out), freeze your cards, and{' '}
                  <Link href="/contact?topic=security">tell us</Link>.
                </li>
              </ul>
            </>
          ),
        },
        {
          id: 'report',
          title: 'Report a security problem',
          body: (
            <>
              <p>
                If you think you’ve found a weakness in NyZen, write to <a href={`mailto:${E.security}`}>{E.security}</a>.
                We reply within one business day and keep you updated until it’s fixed.
              </p>
              <h3>Please include</h3>
              <ul>
                <li>What you found and where: the page, screen or address.</li>
                <li>How to see it happen, step by step.</li>
                <li>What someone could do with it.</li>
              </ul>
              <h3>While you look</h3>
              <ul>
                <li>Use only your own accounts, and never look at, change or keep anyone else’s data or money.</li>
                <li>Don’t disrupt the service: no denial of service, spam or social engineering of our team.</li>
                <li>Give us reasonable time to fix it before telling anyone else.</li>
              </ul>
              <p>
                Research done in good faith within these rules is welcome: we won’t take action against you for it, and
                we’ll credit you if you’d like.
              </p>
            </>
          ),
        },
      ]}
    />
  );
}
