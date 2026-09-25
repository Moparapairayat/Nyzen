import type { Metadata } from 'next';
import { DocNote, DocPage } from '../../components/DocPage';
import { COMPANY, UPDATED } from '../../lib/company';

export const metadata: Metadata = {
  title: 'Complaints',
  description: 'How to complain to NyZen, what we do with it, and how long it takes.',
  alternates: { canonical: '/legal/complaints' },
};

export default function ComplaintsPage() {
  return (
    <DocPage
      eyebrow="Legal"
      title="Complaints"
      back={{ href: '/legal', label: 'All legal documents' }}
      updated={UPDATED.complaints}
      intro={<p>If we got something wrong, tell us. Here is how, and what happens next.</p>}
      sections={[
        {
          id: 'how',
          title: 'How to complain',
          body: (
            <>
              <ul>
                <li>
                  <strong>In the app:</strong> Help → Contact support. This is fastest, because we already know who you
                  are.
                </li>
                <li>
                  <strong>By email:</strong> <a href={`mailto:${COMPANY.emails.complaints}`}>{COMPANY.emails.complaints}</a>,
                  from the email on your account.
                </li>
              </ul>
              <p>Tell us what happened, when, the payment reference if there is one, and what you would like us to do.</p>
            </>
          ),
        },
        {
          id: 'next',
          title: 'What happens next',
          body: (
            <ol>
              <li>We confirm we have your complaint within 2 business days, with a reference.</li>
              <li>Someone who was not involved in what went wrong looks into it.</li>
              <li>
                We send our answer within 15 business days. If it needs longer, we tell you why and answer within 35
                business days at most.
              </li>
            </ol>
          ),
        },
        {
          id: 'money',
          title: 'If money is involved',
          body: (
            <DocNote>
              <p>
                If a payment left your account without your permission, or went wrong because of us, we put the money
                back while we look into the details, unless we have good reason to think you acted fraudulently.
              </p>
            </DocNote>
          ),
        },
        {
          id: 'further',
          title: 'If you are not happy with our answer',
          body: (
            <p>
              You can take your complaint to the financial ombudsman or the regulator responsible for payment services in{' '}
              {COMPANY.jurisdiction}, and, for how we handle your data, to the data protection authority. Our final answer
              will name the right body and how to reach it.
            </p>
          ),
        },
      ]}
    />
  );
}
