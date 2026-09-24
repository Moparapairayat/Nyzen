'use client';

import { LazyMotion, domAnimation, m, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';

/** Rises gently into place the first time it scrolls into view; still for anyone who asks for less motion. */
export function Reveal({
  children,
  delay = 0,
  className,
  as = 'div',
  glow = false,
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
  as?: 'div' | 'li' | 'section';
  /** Light follows the pointer across this panel (see PointerGlow). */
  glow?: boolean;
}) {
  const reduced = useReducedMotion();
  const Tag = m[as];
  return (
    <LazyMotion features={domAnimation}>
      <Tag
        className={className}
        data-glow={glow ? '' : undefined}
        initial={reduced ? false : { opacity: 0, y: 26 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.7, delay, ease: [0.22, 1, 0.36, 1] }}
      >
        {children}
      </Tag>
    </LazyMotion>
  );
}
