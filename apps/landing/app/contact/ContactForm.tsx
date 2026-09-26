'use client';

import { useState } from 'react';
import { CONTACT_TOPICS, type ContactTopic, sendContactMessage } from '../lib/contact';

/** The contact page's form: it sends straight to NyZen's inbox and gives a reference back. */
export function ContactForm({ initialTopic = 'general' }: { initialTopic?: ContactTopic }) {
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
      <div className="doc-note" role="status">
        <b>Thanks, your message is with us.</b>
        <p>
          Your reference is <strong>{reference}</strong>. We reply to {email} within two business days, usually
          sooner.
        </p>
      </div>
    );
  }

  return (
    <form
      className="doc-form contact-page-form"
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
      <label>
        What is it about?
        <select value={topic} onChange={(event) => setTopic(event.target.value as ContactTopic)}>
          {CONTACT_TOPICS.map((item) => (
            <option key={item.code} value={item.code}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Your name (optional)
        <input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} />
      </label>
      <label>
        Your email
        <input
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          maxLength={190}
        />
      </label>
      <label>
        Message
        <textarea
          required
          rows={6}
          minLength={10}
          maxLength={3000}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="How can we help? For your account, never include your password, PIN or card number."
        />
      </label>
      {/* A trap for bots: hidden from people and from screen readers. */}
      <input
        className="contact-trap"
        tabIndex={-1}
        autoComplete="off"
        aria-hidden
        value={website}
        onChange={(event) => setWebsite(event.target.value)}
        name="website"
      />
      {error ? <p className="doc-form-error">{error}</p> : null}
      <button className="btn btn-dark" type="submit" disabled={busy || !email || message.trim().length < 10}>
        {busy ? 'Sending…' : 'Send message'}
      </button>
    </form>
  );
}
