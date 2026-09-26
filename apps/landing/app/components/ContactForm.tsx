'use client';

import { useState } from 'react';
import { CONTACT_TOPICS, type ContactTopic, sendContactMessage } from '../lib/contact';
import { IconArrow, IconCheck } from './icons';

/**
 * The message form, in the glass of the dark sections: topic chips, three fields, and a reply
 * with a reference once it has reached the team. Used on the home page and the contact page.
 */
export function ContactForm({ initialTopic = 'general', inbox }: { initialTopic?: ContactTopic; inbox: string }) {
  const [topic, setTopic] = useState<ContactTopic>(initialTopic);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  if (reference) {
    return (
      <div className="contact-form contact-sent" role="status">
        <span className="contact-sent-mark" aria-hidden>
          <IconCheck size={26} />
        </span>
        <b>Thanks, it’s with us.</b>
        <p>
          Reference <strong>{reference}</strong>. A person on the team replies to {email} within two business days,
          usually the same day.
        </p>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            setReference('');
            setMessage('');
          }}
        >
          Send another
        </button>
      </div>
    );
  }

  const ready = Boolean(email.trim()) && message.trim().length >= 10;

  return (
    <form
      className="contact-form"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        sendContactMessage({ topic, name: name.trim() || undefined, email: email.trim(), message: message.trim(), website })
          .then(setReference)
          .catch((err: Error) => setError(err.message))
          .finally(() => setBusy(false));
      }}
    >
      <span className="form-label">What is it about?</span>
      <div className="topic-row" role="radiogroup" aria-label="Topic">
        {CONTACT_TOPICS.map((item) => (
          <button
            key={item.code}
            type="button"
            role="radio"
            aria-checked={topic === item.code}
            className={topic === item.code ? 'on' : ''}
            onClick={() => setTopic(item.code)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div className="form-pair">
        <label className="form-field">
          <span className="form-label">Your name</span>
          <input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ayesha Rahman" maxLength={120} />
        </label>
        <label className="form-field">
          <span className="form-label">Your email</span>
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            maxLength={190}
          />
        </label>
      </div>
      <label className="form-field">
        <span className="form-label">Message</span>
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="How can we help?"
          rows={5}
          required
          minLength={10}
          maxLength={3000}
        />
        <span className="form-count" aria-hidden>
          {message.length}/3000
        </span>
      </label>
      {/* A trap for bots: hidden from people and from screen readers. */}
      <input className="contact-trap" tabIndex={-1} autoComplete="off" aria-hidden name="website" value={website} onChange={(event) => setWebsite(event.target.value)} />
      {error ? (
        <small className="form-error" role="alert">
          {error}
        </small>
      ) : null}
      <button type="submit" className="btn btn-light btn-lg contact-submit" disabled={busy || !ready}>
        {busy ? 'Sending…' : 'Send message'} <IconArrow />
      </button>
      <small className="form-note">Goes straight to our team at {inbox}. We never ask for your password or PIN.</small>
    </form>
  );
}
