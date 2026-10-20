'use client';

import { useEffect } from 'react';

/** Tries the app once on arrival (phones only), and keeps a button for when that's blocked. */
export function OpenInApp({ href }: { href: string }) {
  useEffect(() => {
    if (/android|iphone|ipad/i.test(navigator.userAgent)) {
      window.location.href = href;
    }
  }, [href]);

  return (
    <a className="btn btn-lg btn-dark" href={href}>
      Open the NyZen app
    </a>
  );
}
