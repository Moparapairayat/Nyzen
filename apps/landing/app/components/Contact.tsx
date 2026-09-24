'use client';

import { useState } from 'react';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import { IconArrow, IconBriefcase, IconChat, IconMail } from './icons';

const EMAIL = 'hello@nyzen.one';

const TOPICS = ['General question', 'My account', 'Business & partnerships', 'Press'];

/**
 * Ways to reach NyZen, and a short message form. There is no inbox behind the page yet, so the
 * form opens the visitor's email app with everything filled in.
 */
export function Contact() {
  const [topic, setTopic] = useState(TOPICS[0]);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');

  const mailto = `mailto:${EMAIL}?subject=${encodeURIComponent(`${topic}${name ? ` — ${name}` : ''}`)}&body=${encodeURIComponent(message)}`;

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
          <form
            className="contact-form"
            onSubmit={(event) => {
              event.preventDefault();
              window.location.href = mailto;
            }}
          >
            <span className="form-label">What is it about?</span>
            <div className="topic-row" role="radiogroup" aria-label="Topic">
              {TOPICS.map((item) => (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={topic === item}
                  className={topic === item ? 'on' : ''}
                  onClick={() => setTopic(item)}
                >
                  {item}
                </button>
              ))}
            </div>
            <label className="form-field">
              <span className="form-label">Your name</span>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ayesha Rahman" />
            </label>
            <label className="form-field">
              <span className="form-label">Message</span>
              <textarea
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                placeholder="How can we help?"
                rows={5}
                required
              />
            </label>
            <button type="submit" className="btn btn-light btn-lg contact-submit" disabled={!message.trim()}>
              Write the email <IconArrow />
            </button>
            <small className="form-note">Opens your email app with this message, addressed to {EMAIL}.</small>
          </form>
        </Reveal>
      </div>
    </section>
  );
}
