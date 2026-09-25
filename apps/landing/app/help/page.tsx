import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { DocPage } from '../components/DocPage';
import { COMPANY } from '../lib/company';
import { FAQS } from '../lib/faq';

export const metadata: Metadata = {
  title: 'Help centre',
  description: 'Answers about NyZen: getting started, adding and sending money, cards, security and your account.',
  alternates: { canonical: '/help' },
};

type Topic = { id: string; title: string; questions: Array<{ q: string; a: ReactNode }> };

const TOPICS: Topic[] = [
  {
    id: 'start',
    title: 'Getting started',
    questions: [
      ...FAQS.slice(0, 1),
      { q: 'What do I need to open an account?', a: 'An email address, a phone number, and an ID document for the identity check. You must be 18 or over.' },
      FAQS[4],
    ],
  },
  {
    id: 'add',
    title: 'Adding and receiving money',
    questions: [
      { q: 'How do I add money?', a: 'In the app, tap Add money and choose bKash or a card. NyZen charges nothing to add money; the amount and anything the method charges is shown before you pay.' },
      FAQS[1],
      {
        q: 'What is a payment link?',
        a: (
          <>
            A link you share to be paid, for a set amount or any amount. Whoever opens it pays from their NyZen balance
            with their PIN. Links look like <strong>nyzen.one/pay/…</strong>.
          </>
        ),
      },
    ],
  },
  {
    id: 'send',
    title: 'Sending money',
    questions: [
      { q: 'Is sending to another NyZen user free?', a: 'Yes. It arrives straight away, and if they keep another currency, they receive it in theirs at the rate shown before you send.' },
      { q: 'Can I cancel a transfer?', a: 'A transfer to a bank or mobile wallet can be cancelled in the app while it is still being checked, and the whole amount, fee included, comes back. A transfer to another NyZen user arrives at once and cannot be cancelled.' },
      { q: 'I sent money to the wrong person. What now?', a: 'Contact support in the app straight away with the reference. We will contact the recipient, but we cannot take money back from their account without their agreement.' },
    ],
  },
  {
    id: 'cards',
    title: 'Cards',
    questions: [
      {
        q: 'What does a virtual card cost?',
        a: (
          <>
            See <Link href="/fees#cards">fees</Link>. Topping it up and withdrawing back to your balance are free.
          </>
        ),
      },
      { q: 'A card payment was declined. Why?', a: 'Open the payment in the app: when the card network gives a reason, it is shown there. The usual ones are not enough money on the card, the card being frozen, or online payments switched off.' },
      { q: 'What do spending caps do?', a: 'They alert you when you pass them. To stop payments, freeze the card.' },
    ],
  },
  {
    id: 'security',
    title: 'Security',
    questions: [
      FAQS[3],
      { q: 'I forgot my PIN.', a: 'Tap Forgot PIN on the PIN screen. We send a code to your email, then you choose a new PIN.' },
      {
        q: 'Someone contacted me claiming to be NyZen.',
        a: (
          <>
            NyZen will never ask for your password, PIN or codes. Don’t share them, and report it to{' '}
            <a href={`mailto:${COMPANY.emails.security}`}>{COMPANY.emails.security}</a>.
          </>
        ),
      },
    ],
  },
  {
    id: 'account',
    title: 'Your account',
    questions: [
      {
        q: 'How do I check a NyZen statement is genuine?',
        a: (
          <>
            Scan the code on the statement, or enter its number and seal at <Link href="/verify/statement">Verify a statement</Link>.
          </>
        ),
      },
      {
        q: 'How do I close my account?',
        a: (
          <>
            In the app under Profile &amp; settings → Close account, or on the web at <Link href="/delete-account">Close your account</Link>. Move or
            withdraw your balance first.
          </>
        ),
      },
      FAQS[5],
    ],
  },
];

export default function HelpPage() {
  return (
    <DocPage
      eyebrow="Help"
      title="How can we help?"
      intro={
        <p>
          Answers to what people ask most. Still stuck? In the app, go to Help and message us, or write to{' '}
          <a href={`mailto:${COMPANY.emails.support}`} style={{ color: 'var(--mint)' }}>
            {COMPANY.emails.support}
          </a>
          .
        </p>
      }
      sections={TOPICS.map((topic) => ({
        id: topic.id,
        title: topic.title,
        body: (
          <div>
            {topic.questions.map((item) => (
              <details key={item.q} className="doc-faq">
                <summary>{item.q}</summary>
                <div>{item.a}</div>
              </details>
            ))}
          </div>
        ),
      }))}
    />
  );
}
