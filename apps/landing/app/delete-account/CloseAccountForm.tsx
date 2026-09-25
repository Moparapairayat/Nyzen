'use client';

import { useState } from 'react';
import { API } from '../lib/waitlist';

type Step = 'email' | 'code' | 'done';

async function post(path: string, body: Record<string, unknown>) {
  const response = await fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const first = data?.errors ? Object.values(data.errors as Record<string, string[]>)[0]?.[0] : null;
    throw new Error(first || data?.message || 'Something went wrong. Please try again.');
  }
  return data;
}

/** Closing an account from the web: the account's email gets a code, the code confirms. */
export function CloseAccountForm() {
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [requestId, setRequestId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (step === 'done') {
    return (
      <div className="doc-note" role="status">
        <b>Your account is closed.</b>
        <p>
          You have been signed out everywhere. We keep the records the law requires for the time it requires, then
          delete them. Nothing else is needed from you.
        </p>
      </div>
    );
  }

  if (step === 'code') {
    return (
      <form
        className="doc-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(async () => {
            await post('/public/account-deletion/confirm', { request_id: requestId, email, code, reason: reason || undefined });
            setStep('done');
          });
        }}
      >
        <p style={{ margin: 0 }}>
          If <strong>{email}</strong> has a NyZen account, we have sent it a 6-digit code. It works for 10 minutes.
        </p>
        <label>
          Code
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
          />
        </label>
        <label>
          Why are you leaving? (optional)
          <select value={reason} onChange={(event) => setReason(event.target.value)}>
            <option value="">Rather not say</option>
            <option value="not_using">I don’t use it any more</option>
            <option value="fees">Fees</option>
            <option value="missing_feature">Something I need is missing</option>
            <option value="privacy">Privacy</option>
            <option value="other">Something else</option>
          </select>
        </label>
        {error ? <p className="doc-form-error">{error}</p> : null}
        <button className="btn btn-dark" type="submit" disabled={busy || code.length !== 6}>
          {busy ? 'Closing…' : 'Close my account'}
        </button>
        <button className="btn btn-outline" type="button" onClick={() => setStep('email')} disabled={busy}>
          Use a different email
        </button>
      </form>
    );
  }

  return (
    <form
      className="doc-form"
      onSubmit={(event) => {
        event.preventDefault();
        void run(async () => {
          const data = await post('/public/account-deletion/start', { email });
          setRequestId(String(data.request_id ?? ''));
          setStep('code');
        });
      }}
    >
      <label>
        Your account’s email
        <input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value.trim())} />
      </label>
      {error ? <p className="doc-form-error">{error}</p> : null}
      <button className="btn btn-dark" type="submit" disabled={busy || !email}>
        {busy ? 'Sending…' : 'Send me a code'}
      </button>
    </form>
  );
}
