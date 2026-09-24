'use client';

import { useState } from 'react';
import { AnimatePresence, LazyMotion, domAnimation, m } from 'framer-motion';
import { SectionHead } from './SectionHead';
import { IconPlus } from './icons';

const QUESTIONS = [
  {
    q: 'Which currencies can I hold?',
    a: 'US dollars, euros, British pounds and Bangladeshi taka. You can keep a balance in each and convert between them whenever you like, with the fee and rate shown before you confirm.',
  },
  {
    q: 'How do I get paid from abroad?',
    a: 'Open your own USD, GBP or BDT account details in the app. Share them with a client or employer and their bank transfer lands straight in your NyZen balance. You can also send a payment link that anyone can pay by card.',
  },
  {
    q: 'What does a virtual card cost?',
    a: 'The app shows the issue fee and any first top-up before you create a card, so there are no surprises. Each card has its own balance, design and controls.',
  },
  {
    q: 'Is my money safe if I lose my phone?',
    a: 'Every payment needs your PIN or fingerprint, and card details stay hidden until you unlock them. From another device you can sign out your lost phone, and freeze or cancel any card.',
  },
  {
    q: 'Why do you ask for my ID?',
    a: 'Verifying who you are keeps your account from being opened or used by anyone else, and it’s required to hold and move money. It’s a one-time check.',
  },
  {
    q: 'When can I download it?',
    a: 'NyZen is coming soon to the App Store and Google Play. Check back here, the store links will appear the day it goes live.',
  },
];

export function Faq() {
  const [open, setOpen] = useState<number | null>(0);

  return (
    <LazyMotion features={domAnimation}>
      <section className="section section-light faq-section" id="faq">
        <div className="container faq-grid">
          <div className="faq-intro">
            <SectionHead
              index="08"
              label="FAQ"
              title={
                <>
                  Questions, <em>answered.</em>
                </>
              }
              sub="Anything else? Write to us from Help & support inside the app."
            />
          </div>
          <div className="faq-list">
            {QUESTIONS.map((item, index) => {
              const isOpen = open === index;
              return (
                <div key={item.q} className={`faq-item${isOpen ? ' open' : ''}`} data-glow="">
                  <button
                    type="button"
                    className="faq-q"
                    aria-expanded={isOpen}
                    aria-controls={`faq-a-${index}`}
                    onClick={() => setOpen(isOpen ? null : index)}
                  >
                    <span className="faq-number">{String(index + 1).padStart(2, '0')}</span>
                    <span className="faq-text">{item.q}</span>
                    <span className="faq-icon">
                      <IconPlus />
                    </span>
                  </button>
                  <AnimatePresence initial={false}>
                    {isOpen ? (
                      <m.div
                        id={`faq-a-${index}`}
                        className="faq-a"
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                      >
                        <p>{item.a}</p>
                      </m.div>
                    ) : null}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </LazyMotion>
  );
}
