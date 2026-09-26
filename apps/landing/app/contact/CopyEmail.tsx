'use client';

import { useState } from 'react';
import { IconCheck } from '../components/icons';

/** An email address you can open or copy; copying says so for a moment. */
export function CopyEmail({ email }: { email: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="team-email">
      <a href={`mailto:${email}`}>{email}</a>
      <button
        type="button"
        className={`team-copy${copied ? ' is-done' : ''}`}
        aria-label={copied ? 'Copied' : `Copy ${email}`}
        onClick={() => {
          void navigator.clipboard?.writeText(email).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1600);
          });
        }}
      >
        {copied ? <IconCheck size={14} /> : 'Copy'}
      </button>
    </span>
  );
}
