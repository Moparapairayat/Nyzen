'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion, useScroll, useSpring } from 'framer-motion';
import { AppleLogo, IconArrow, IconClose, IconMenu, PlayLogo } from './icons';

const LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'cards', label: 'Cards' },
  { id: 'get-paid', label: 'Get paid' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'faq', label: 'FAQ' },
  { id: 'contact', label: 'Contact' },
];

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * A floating glass capsule: it tightens once the page scrolls, steps aside while you read downwards
 * and comes back the moment you scroll up. A pill slides to the section you're in, and a thin line
 * along its foot shows how far down the page you are.
 */
export function Header() {
  const reduced = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [hovered, setHovered] = useState<string | null>(null);
  const lastY = useRef(0);

  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.3 });

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 24);
      // Hide while reading down, return on the way up; never hide near the top.
      setHidden(y > 320 && y > lastY.current + 4);
      if (y < lastY.current - 4 || y < 320) setHidden(false);
      lastY.current = y;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // The section in the middle of the screen is the one you're reading.
  useEffect(() => {
    const sections = LINKS.map((link) => document.getElementById(link.id)).filter(
      (element): element is HTMLElement => Boolean(element),
    );
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(entry.target.id);
        });
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    sections.forEach((section) => observer.observe(section));
    const onTop = () => {
      if (window.scrollY < 200) setActive(null);
    };
    window.addEventListener('scroll', onTop, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', onTop);
    };
  }, []);

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : '';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const highlight = hovered ?? active;

  return (
    <LazyMotion features={domAnimation}>
      <m.header
        className={`site-header${scrolled ? ' is-scrolled' : ''}${open ? ' is-open' : ''}`}
        initial={reduced ? false : { y: -24, opacity: 0 }}
        animate={{ y: hidden && !open ? -110 : 0, opacity: 1 }}
        transition={{ duration: 0.5, ease: EASE }}
      >
        <div className="header-shell">
          <Link href="/#top" className="brand" aria-label="NyZen home" onClick={() => setOpen(false)}>
            <Image src="/brand/nyzen-wordmark.png" alt="NyZen" width={486} height={143} priority />
          </Link>

          <nav className="header-links" aria-label="Main" onMouseLeave={() => setHovered(null)}>
            {LINKS.map((link) => (
              <a
                key={link.id}
                href={`/#${link.id}`}
                className={active === link.id ? 'is-active' : ''}
                aria-current={active === link.id ? 'true' : undefined}
                onMouseEnter={() => setHovered(link.id)}
              >
                {highlight === link.id ? (
                  <m.span
                    className="link-pill"
                    layoutId="header-pill"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                  />
                ) : null}
                <span className="link-text">{link.label}</span>
              </a>
            ))}
          </nav>

          <Link className="header-cta" href="/#download">
            <span>Join waitlist</span>
            <span className="header-cta-icon">
              <IconArrow size={16} />
            </span>
          </Link>

          <button
            type="button"
            className="menu-toggle"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? <IconClose /> : <IconMenu />}
          </button>

          <m.span className="header-progress" style={{ scaleX: progress }} aria-hidden />
        </div>
      </m.header>

      <AnimatePresence>
        {open ? (
          <m.div
            className="mobile-menu"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <nav aria-label="Mobile">
              {LINKS.map((link, index) => (
                <m.a
                  key={link.id}
                  href={`/#${link.id}`}
                  onClick={() => setOpen(false)}
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.06 * index + 0.08, ease: EASE }}
                >
                  <span className="mobile-index">{String(index + 1).padStart(2, '0')}</span>
                  {link.label}
                </m.a>
              ))}
            </nav>
            <m.div
              className="mobile-foot"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.45, ease: EASE }}
            >
              <Link className="btn btn-light btn-lg" href="/#download" onClick={() => setOpen(false)}>
                Join the waitlist <IconArrow />
              </Link>
              <div className="mobile-stores">
                <span className="store-badge">
                  <AppleLogo size={20} />
                  <span>
                    <small>Coming soon</small>
                    <b>App Store</b>
                  </span>
                </span>
                <span className="store-badge">
                  <PlayLogo size={18} />
                  <span>
                    <small>Coming soon</small>
                    <b>Google Play</b>
                  </span>
                </span>
              </div>
            </m.div>
          </m.div>
        ) : null}
      </AnimatePresence>
    </LazyMotion>
  );
}
