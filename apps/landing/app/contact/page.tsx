import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ContactForm } from '../components/ContactForm';
import { Footer } from '../components/Footer';
import { Header } from '../components/Header';
import { Reveal } from '../components/Reveal';
import {
  IconArrow,
  IconBook,
  IconBriefcase,
  IconChat,
  IconEyeOff,
  IconMail,
  IconReceipt,
  IconShield,
  IconUsers,
} from '../components/icons';
import { COMPANY } from '../lib/company';
import { CONTACT_TOPICS, type ContactTopic } from '../lib/contact';
import { CopyEmail } from './CopyEmail';

export const metadata: Metadata = {
  title: 'Contact',
  description: 'Talk to a person at NyZen: send a message, or write to the right team directly.',
  alternates: { canonical: '/contact' },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const E = COMPANY.emails;

const TEAMS: Array<{ icon: ReactNode; title: string; body: string; email: string }> = [
  { icon: <IconMail size={20} />, title: 'General questions', body: 'Before you join, or anything that doesn’t fit elsewhere.', email: E.hello },
  { icon: <IconChat size={20} />, title: 'Help with your account', body: 'Payments, cards, top-ups, sign-in.', email: E.support },
  { icon: <IconBriefcase size={20} />, title: 'Business & press', body: 'Partnerships, merchants, platforms and media.', email: E.hello },
  { icon: <IconEyeOff size={20} />, title: 'Your data', body: 'A copy of your data, corrections, deletion.', email: E.privacy },
  { icon: <IconBook size={20} />, title: 'Complaints', body: 'When something went wrong and wasn’t put right.', email: E.complaints },
  { icon: <IconShield size={20} />, title: 'Security reports', body: 'A weakness you found, or a scam using our name.', email: E.security },
];

const FACTS = [
  { value: '2 days', label: 'longest wait for a reply' },
  { value: 'People', label: 'read every message, no bots' },
  { value: 'EN · বাংলা', label: 'write in either' },
];

export default async function ContactPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const asked = typeof params.topic === 'string' ? params.topic : '';
  const topic = CONTACT_TOPICS.some((item) => item.code === asked) ? (asked as ContactTopic) : 'general';

  return (
    <>
      <Header />
      <div className="page-content">
        <main>
          {/* The conversation starts here: who you'll reach, and the form beside it. */}
          <section className="section section-dark contact-section contact-page-hero">
            <div className="section-glow" aria-hidden />
            <div className="section-glow alt" aria-hidden />
            <div className="container contact-grid">
              <div className="contact-info">
                <Reveal className="section-head">
                  <h1 className="section-title light contact-page-title">
                    Talk to <em>a real person.</em>
                  </h1>
                  <p className="section-sub light">
                    Questions before you join, help with your account, or an idea to build together. Whatever it is, a
                    person on the team reads it and writes back.
                  </p>
                </Reveal>

                <Reveal className="contact-facts" delay={0.05}>
                  {FACTS.map((fact) => (
                    <span key={fact.label}>
                      <b>{fact.value}</b>
                      <small>{fact.label}</small>
                    </span>
                  ))}
                </Reveal>

                <div className="contact-ways">
                  <Reveal glow className="contact-way" delay={0.1}>
                    <span className="control-icon">
                      <IconChat size={20} />
                    </span>
                    <span>
                      <b>Already a member?</b>
                      <small>Help &amp; support in the app is fastest: we see your account straight away.</small>
                    </span>
                  </Reveal>
                  <Reveal glow className="contact-way" delay={0.15}>
                    <span className="control-icon">
                      <IconMail size={20} />
                    </span>
                    <span>
                      <b>Rather write an email?</b>
                      <a href={`mailto:${E.hello}`}>{E.hello}</a>
                    </span>
                  </Reveal>
                </div>
              </div>

              <Reveal className="contact-form-wrap" delay={0.1}>
                <ContactForm initialTopic={topic} inbox={E.hello} />
              </Reveal>
            </div>
          </section>

          {/* Straight to the right desk. */}
          <section className="section section-light contact-teams-section">
            <div className="container">
              <Reveal className="section-head">
                <h2 className="section-title">
                  Write to <em>the right team.</em>
                </h2>
                <p className="section-sub">Each address goes to the people who handle it, so nothing waits to be passed along.</p>
              </Reveal>
              <div className="team-grid">
                {TEAMS.map((team, index) => (
                  <Reveal key={team.title} className="team-card" delay={index * 0.04}>
                    <span className="team-icon">{team.icon}</span>
                    <b>{team.title}</b>
                    <p>{team.body}</p>
                    <CopyEmail email={team.email} />
                  </Reveal>
                ))}
              </div>
            </div>
          </section>

          {/* The one rule worth repeating. */}
          <section className="contact-promise">
            <div className="container contact-promise-inner">
              <span className="contact-promise-icon" aria-hidden>
                <IconShield size={26} />
              </span>
              <div>
                <b>NyZen will never ask for your password, PIN, codes or card number.</b>
                <p>Not by email, phone, SMS or chat. If someone does, it isn’t us: don’t answer, and tell us.</p>
              </div>
              <Link className="btn btn-light" href="/security">
                How we keep you safe <IconArrow />
              </Link>
            </div>
          </section>

          {/* Often the answer is already written. */}
          <section className="section section-light contact-more-section">
            <div className="container contact-more">
              <div>
                <Reveal className="section-head">
                  <h2 className="section-title">
                    Maybe it’s <em>already answered.</em>
                  </h2>
                </Reveal>
                <div className="quick-links">
                  {[
                    { href: '/help', icon: <IconUsers size={18} />, title: 'Help centre', body: 'Accounts, cards, sending and security.' },
                    { href: '/fees', icon: <IconReceipt size={18} />, title: 'Fees', body: 'Every price, in one place.' },
                    { href: '/verify/statement', icon: <IconShield size={18} />, title: 'Verify a statement', body: 'Check a NyZen statement is genuine.' },
                    { href: '/delete-account', icon: <IconEyeOff size={18} />, title: 'Close your account', body: 'In the app, or here on the web.' },
                  ].map((item) => (
                    <Link key={item.href} href={item.href} className="quick-link">
                      <span className="team-icon">{item.icon}</span>
                      <span>
                        <b>{item.title}</b>
                        <small>{item.body}</small>
                      </span>
                      <IconArrow size={16} />
                    </Link>
                  ))}
                </div>
              </div>
              <Reveal className="company-card">
                <b className="company-name">{COMPANY.legalName}</b>
                {COMPANY.registration ? <small>{COMPANY.registration}</small> : null}
                <p>{COMPANY.address}</p>
                <Link href="/legal">Legal documents</Link>
              </Reveal>
            </div>
          </section>
        </main>
      </div>
      <Footer />
    </>
  );
}
