import Link from 'next/link';
import { Header } from './components/Header';

/** An address that doesn't exist: say so kindly and point somewhere useful. */
export default function NotFound() {
  return (
    <>
      <Header />
      <main className="lost">
        <div>
          <div className="lost-code" aria-hidden>
            404
          </div>
          <h1>This page isn’t here</h1>
          <p>The link may be old or mistyped. If someone sent you a payment link, ask them to send it again.</p>
          <div className="lost-actions">
            <Link className="btn btn-lg btn-light" href="/">
              Go to the home page
            </Link>
            <Link className="btn btn-lg btn-ghost" href="/help">
              Help centre
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}
