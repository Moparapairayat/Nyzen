'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { STORE_KEY, cleanCode, fetchSpot, readStore } from '../lib/waitlist';
import { IconArrow, IconClose } from './icons';

/**
 * Someone arriving on a friend's link is greeted by that friend's name, with a way straight to
 * the waitlist. It stays out of the way of people who have already joined.
 */
export function RefInvite() {
  const [inviter, setInviter] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const ref = cleanCode(new URLSearchParams(window.location.search).get('ref'));
    if (!ref || readStore(STORE_KEY)) return undefined;
    let timer = 0;
    fetchSpot(ref).then((data) => {
      if (!data?.first_name) return;
      setInviter(data.first_name);
      timer = window.setTimeout(() => setOpen(true), 1400);
    });
    return () => window.clearTimeout(timer);
  }, []);

  if (!inviter) return null;

  return (
    <div className={`ref-invite${open ? ' is-open' : ''}`} role="dialog" aria-label="Invitation" aria-hidden={!open}>
      <span className="ref-face" aria-hidden>
        {inviter.charAt(0)}
      </span>
      <span className="ref-text">
        <b>{inviter} invited you to NyZen</b>
        <small>Join the waitlist and you both move up the line.</small>
      </span>
      <Link className="ref-join" href="/#download" onClick={() => setOpen(false)} tabIndex={open ? 0 : -1}>
        Join <IconArrow size={14} />
      </Link>
      <button
        type="button"
        className="ref-close"
        aria-label="Dismiss"
        onClick={() => setOpen(false)}
        tabIndex={open ? 0 : -1}
      >
        <IconClose size={16} />
      </button>
    </div>
  );
}
