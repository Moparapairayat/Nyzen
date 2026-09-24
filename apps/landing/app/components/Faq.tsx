'use client';

import { useState } from 'react';
import { AnimatePresence, LazyMotion, domAnimation, m } from 'framer-motion';
import { SectionHead } from './SectionHead';
import { FAQS as QUESTIONS } from '../lib/faq';
import { IconPlus } from './icons';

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
