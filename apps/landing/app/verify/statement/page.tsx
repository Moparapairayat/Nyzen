import type { Metadata } from 'next';
import { DocNote, DocPage } from '../../components/DocPage';
import { COMPANY } from '../../lib/company';
import { API } from '../../lib/waitlist';

export const metadata: Metadata = {
  title: 'Verify a statement',
  description: 'Check that a NyZen statement is genuine and unchanged, using its number and security seal.',
  alternates: { canonical: '/verify/statement' },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

type Checked = {
  valid: boolean;
  statement?: {
    statement_no: string;
    holder: string | null;
    currency: string;
    period_start: string;
    period_end: string;
    opening_balance: number;
    closing_balance: number;
    money_in: number;
    money_out: number;
    transaction_count: number;
    issued_at: string | null;
  };
};

const one = (value: string | string[] | undefined) => (typeof value === 'string' ? value.trim() : '');

async function check(no: string, seal: string): Promise<Checked | null> {
  try {
    const query = new URLSearchParams({ no, seal });
    const response = await fetch(`${API}/public/statements/verify?${query}`, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;
    return (await response.json()) as Checked;
  } catch {
    return null;
  }
}

const money = (amount: number, currency: string) => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
  } catch {
    return `${amount.toFixed(2)} ${currency}`;
  }
};

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

export default async function VerifyStatementPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const no = one(params.no).toUpperCase();
  const seal = one(params.seal).replace(/\s+/g, '').toUpperCase();
  const asked = Boolean(no && seal);
  const result = asked ? await check(no, seal) : null;
  const statement = result?.valid ? result.statement : undefined;

  return (
    <DocPage
      eyebrow="Statements"
      title="Verify a statement"
      intro={
        <p>
          Every NyZen statement carries a number and a security seal only NyZen can make. Check them here to confirm the
          statement is genuine and its figures unchanged.
        </p>
      }
    >
      {asked && result === null ? (
        <DocNote tone="warn" title="We couldn't check right now">
          <p>Please try again in a minute.</p>
        </DocNote>
      ) : null}

      {asked && result && !statement ? (
        <div className="verify-result is-invalid" role="status">
          <b>This statement could not be verified</b>
          <span>
            The number and seal don’t match a statement NyZen issued. Check them for typos. If they are right, the
            document may have been altered: don’t rely on it, and tell us at{' '}
            <a href={`mailto:${COMPANY.emails.security}`}>{COMPANY.emails.security}</a>.
          </span>
        </div>
      ) : null}

      {statement ? (
        <>
          <div className="verify-result is-valid" role="status">
            <b>Genuine NyZen statement</b>
            <span>Issued on {day(statement.issued_at)}. Compare these figures with the document you were given.</span>
          </div>
          <dl className="verify-rows" style={{ marginBottom: 28 }}>
            {[
              ['Statement no.', statement.statement_no],
              ['Account holder', statement.holder ?? '—'],
              ['Period', `${day(statement.period_start)} – ${day(statement.period_end)}`],
              ['Currency', statement.currency],
              ['Opening balance', money(statement.opening_balance, statement.currency)],
              ['Money in', money(statement.money_in, statement.currency)],
              ['Money out', money(statement.money_out, statement.currency)],
              ['Closing balance', money(statement.closing_balance, statement.currency)],
              ['Transactions', String(statement.transaction_count)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}

      <form className="doc-form" method="get" action="/verify/statement">
        <label>
          Statement number
          <input name="no" placeholder="NZS-202609-AB12CD" defaultValue={no} required autoComplete="off" />
        </label>
        <label>
          Security seal
          <input name="seal" placeholder="As printed under the code" defaultValue={seal} required autoComplete="off" />
        </label>
        <button className="btn btn-dark" type="submit">
          Check statement
        </button>
      </form>
      <p>
        Both are printed at the end of the statement, beside the code. Scanning the code fills them in for you. The
        holder’s name is shown partly hidden, enough to match the document without revealing it.
      </p>
    </DocPage>
  );
}
