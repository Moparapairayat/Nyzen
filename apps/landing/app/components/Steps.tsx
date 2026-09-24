'use client';

import { useRef } from 'react';
import { LazyMotion, domAnimation, m, useScroll, useSpring } from 'framer-motion';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import { IconCheck, IconPhone, IconShield } from './icons';

const STEPS = [
  {
    icon: <IconPhone />,
    title: 'Download NyZen',
    body: 'Sign up with your phone number and set a PIN. About two minutes.',
  },
  {
    icon: <IconShield />,
    title: 'Verify once',
    body: 'Scan your ID and take a quick selfie so your money is only ever yours.',
  },
  {
    icon: <IconCheck />,
    title: 'Move money',
    body: 'Add money, get a card and start sending, spending and getting paid.',
  },
];

/** Three steps on a line that fills in as the section scrolls past. */
export function Steps() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 80%', 'end 50%'] });
  const fill = useSpring(scrollYProgress, { stiffness: 90, damping: 24 });

  return (
    <LazyMotion features={domAnimation}>
      <section className="section section-light steps-section">
        <div className="container">
          <SectionHead
            index="07"
            label="How it works"
            center
            title={
              <>
                Up and running <em>before your coffee cools.</em>
              </>
            }
          />
          <div className="steps-wrap" ref={ref}>
            <span className="steps-track" aria-hidden>
              <m.span className="steps-fill" style={{ scaleX: fill }} />
              <i className="steps-dot" />
            </span>
            <ol className="steps">
              {STEPS.map((step, index) => (
                <Reveal as="li" glow key={step.title} className="step" delay={0.1 * index}>
                  <span className="step-number">
                    <span className="step-icon">{step.icon}</span>
                    <em>{String(index + 1).padStart(2, '0')}</em>
                  </span>
                  <b>{step.title}</b>
                  <small>{step.body}</small>
                </Reveal>
              ))}
            </ol>
          </div>
        </div>
      </section>
    </LazyMotion>
  );
}
