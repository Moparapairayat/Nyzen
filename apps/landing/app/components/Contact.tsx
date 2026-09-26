'use client';

import { useState } from 'react';
import { CONTACT_TOPICS, type ContactTopic, sendContactMessage } from '../lib/contact';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import { IconArrow, IconBriefcase, IconChat, IconMail } from './icons';

const EMAIL = 'hello@nyzen.one';

// Security reports have their own page; the home form keeps to the everyday topics.
const TOPICS = CONTACT_TOPICS.filter((item) => item.code !== 'security');

/** Ways to reach NyZen, and a short message form that goes straight to the team's inbox. */
export function Contact() {
  const [topic, setTopic] = useState<ContactTopic>(TOPICS[0].code);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [website, setWebsite] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');

  return (
    <section className="section section-dark contact-section" id="contact">
      <div className="section-glow" aria-hidden />
      <div className="container contact-grid">
        <div className="contact-info">
          <SectionHead
            index="09"
            label="Contact"
            dark
            title={
              <>
                Talk to <em>a real person.</em>
              </>
            }
            sub="Questions before you join, help with your account, or an idea to build together, we read everything."
          />
          <div className="contact-ways">
            <Reveal glow className="contact-way">
              <span className="control-icon">
                <IconMail size={20} />
              </span>
              <span>
                <b>Email us</b>
                <a href={`mailto:${EMAIL}`}>{EMAIL}</a>
              </span>
            </Reveal>
            <Reveal glow className="contact-way" delay={0.05}>
              <span className="control-icon">
                <IconChat size={20} />
              </span>
              <span>
                <b>Already a member?</b>
                <small>Open Help &amp; support in the app for the fastest reply.</small>
              </span>
            </Reveal>
            <Reveal glow className="contact-way" delay={0.1}>
              <span className="control-icon">
                <IconBriefcase size={20} />
              </span>
              <span>
                <b>Business &amp; partnerships</b>
                <small>Banks, merchants and platforms, choose that topic in the form.</small>
              </span>
            </Reveal>
          </div>
        </div>

        <Reveal className="contact-form-wrap" delay={0.1}>
          {reference ? (
            <div className="contact-form contact-sent" role="status">
              <b>Thanks, your message is with us.</b>
              <p>
                Reference <strong>{reference}</strong>. We reply to {email} within two business days, usually sooner.
              </p>
            </div>
          ) : (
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
              {TOPICS.map((item) => (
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
            <label className="form-field">
              <span className="form-label">Your name</span>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ayesha Rahman" />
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
              />
            </label>
            <label className="form-field">
              <span className="form-label">Message</span>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="How can we help?"
                rows={5}
                required
                minLength={10}
              />
            </label>
            <input
              className="contact-trap"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden
              name="website"
              value={website}
              onChange={(event) => setWebsite(event.target.value)}
            />
            {error ? <small className="form-error">{error}</small> : null}
            <button
              type="submit"
              className="btn btn-light btn-lg contact-submit"
              disabled={busy || !email.trim() || message.trim().length < 10}
            >
              {busy ? 'Sending…' : 'Send message'} <IconArrow />
            </button>
            <small className="form-note">Goes straight to our team at {EMAIL}. We never ask for your password or PIN.</small>
          </form>
          )}
        </Reveal>
      </div>
    </section>
  );
}
