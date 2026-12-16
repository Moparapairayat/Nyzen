'use client';

import Link from 'next/link';
import Image from 'next/image';
import type { PointerEvent, ReactNode } from 'react';
import {
  LazyMotion,
  domAnimation,
  m,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { NyzenCard } from './NyzenCard';
import { AppleLogo, IconArrow, IconCheck, IconRequest, IconSnow, IconSwap, PlayLogo } from './icons';
import { Flag, type FlagCode } from './Flag';

const EASE = [0.22, 1, 0.36, 1] as const;

const LINE_ONE = ['Your', 'money,'];
const LINE_TWO = ['in', 'motion.'];

const ORBIT: FlagCode[] = ['USD', 'USDT', 'BDT'];

// The app's Android package id (apps/user/app.config.js). Set NEXT_PUBLIC_PLAY_STORE_URL to
// override it once the listing's final URL is known.
const PLAY_STORE_URL =
  process.env.NEXT_PUBLIC_PLAY_STORE_URL || 'https://play.google.com/store/apps/details?id=com.nyzen.user';

/** A piece that drifts with the pointer; deeper pieces move further, which reads as depth. */
function Depth({
  children,
  depth,
  px,
  py,
  className,
}: {
  children: ReactNode;
  depth: number;
  px: MotionValue<number>;
  py: MotionValue<number>;
  className?: string;
}) {
  const x = useTransform(px, (value) => value * depth);
  const y = useTransform(py, (value) => value * depth);
  return (
    <m.div className={className} style={{ x, y }}>
      {children}
    </m.div>
  );
}

function Note({ icon, tone, title, meta }: { icon: ReactNode; tone: string; title: string; meta: string }) {
  return (
    <div className="float-note">
      <span className={`note-icon ${tone}`}>{icon}</span>
      <span>
        <b>{title}</b>
        <small>{meta}</small>
      </span>
    </div>
  );
}

/** The first screen: the promise on the left, the real app floating in its own light on the right. */
export function Hero() {
  const reduced = useReducedMotion();

  // Pointer position across the hero, from -0.5 to 0.5, eased so nothing jitters.
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const px = useSpring(rawX, { stiffness: 60, damping: 18, mass: 0.6 });
  const py = useSpring(rawY, { stiffness: 60, damping: 18, mass: 0.6 });
  const tiltY = useTransform(px, (value) => value * 14 - 6);
  const tiltX = useTransform(py, (value) => value * -12 + 2);

  // A soft light that follows the pointer.
  const lightX = useMotionValue(70);
  const lightY = useMotionValue(40);
  const spotlight = useMotionTemplate`radial-gradient(600px circle at ${lightX}% ${lightY}%, rgba(94, 234, 212, 0.14), transparent 60%)`;

  const onMove = (event: PointerEvent<HTMLElement>) => {
    if (reduced || event.pointerType !== 'mouse') return;
    const rect = event.currentTarget.getBoundingClientRect();
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    rawX.set(nx - 0.5);
    rawY.set(ny - 0.5);
    lightX.set(nx * 100);
    lightY.set(ny * 100);
  };

  const onLeave = () => {
    rawX.set(0);
    rawY.set(0);
  };

  const rise = (delay: number) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 24 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.8, delay, ease: EASE },
        };

  const word = (text: string, index: number, base: number, accent = false) => (
    <span key={text} className="word-mask">
      {index > 0 ? ' ' : null}
      <m.span
        className={`word${accent ? ' word-accent' : ''}`}
        initial={reduced ? false : { y: '110%' }}
        animate={{ y: '0%' }}
        transition={{ duration: 0.9, delay: base + index * 0.08, ease: EASE }}
      >
        {text}
      </m.span>
    </span>
  );

  return (
    <LazyMotion features={domAnimation}>
      <section className="hero" id="top" onPointerMove={onMove} onPointerLeave={onLeave}>
        <div className="hero-bg" aria-hidden>
          <span className="aurora a1" />
          <span className="aurora a2" />
          <span className="aurora a3" />
          <m.span className="hero-spotlight" style={{ background: spotlight }} />
          <span className="hero-grain" />
        </div>

        <div className="container hero-inner">
          <div className="hero-copy">
            <m.span className="hero-pill" {...rise(0.05)}>
              <span className="live-dot" />
              Now available on iPhone &amp; Android
            </m.span>

            <h1 className="hero-title">
              <span className="title-line">{LINE_ONE.map((text, index) => word(text, index, 0.15))}</span>
              <span className="title-line">{LINE_TWO.map((text, index) => word(text, index, 0.35, true))}</span>
            </h1>

            <m.p className="hero-sub" {...rise(0.6)}>
              Send, spend and get paid from one calm app. Dollars and USDT side by side, money home to bKash, Nagad
              or any bank in Bangladesh, and virtual cards you control down to the last setting.
            </m.p>

            <m.div className="hero-ctas" {...rise(0.72)}>
              <Link className="cta-primary" href="/#download">
                Join the waitlist
                <IconArrow size={16} />
              </Link>
              <a className="cta-secondary" href="#tour">
                See how it works
              </a>
            </m.div>

            <m.ul className="hero-points" {...rise(0.84)}>
              {['Fingerprint approvals', 'Freeze cards in one tap', 'Your own account details'].map((point) => (
                <li key={point}>
                  <IconCheck size={16} /> {point}
                </li>
              ))}
            </m.ul>
          </div>

          <m.div
            className="hero-visual"
            initial={reduced ? false : { opacity: 0, scale: 0.94, y: 30 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 1.1, delay: 0.25, ease: EASE }}
          >
            <div className="orbit-wrap" aria-hidden>
            <div className="orbit">
              <span className="orbit-ring r1" />
              <span className="orbit-ring r2" />
              <div className="orbit-track">
                {ORBIT.map((code, index) => (
                  <span key={code} className={`orbit-chip c${index}`}>
                    <span className="orbit-chip-inner">
                      <Flag code={code} size={14} /> {code}
                    </span>
                  </span>
                ))}
              </div>
            </div>
            </div>

            <Depth depth={-40} px={px} py={py} className="layer float-card">
              <NyzenCard design="signature" network="mastercard" last4="5531" className="float-card-face" />
            </Depth>

            <div className="phone-stage">
              <m.div className="phone" style={{ rotateX: tiltX, rotateY: tiltY }} aria-hidden>
                <div className="phone-screen">
                  <Image
                    className="phone-shot"
                    src="/brand/app-home.jpg"
                    alt=""
                    width={720}
                    height={1471}
                    sizes="320px"
                    priority
                  />
                  <span className="phone-island" />
                  <span className="phone-glare" />
                </div>
              </m.div>
            </div>

            <Depth depth={56} px={px} py={py} className="layer note-in">
              <Note
                icon={<IconRequest size={16} />}
                tone="in"
                title="+$500.00 from Acme"
                meta="Arrived via ACH · just now"
              />
            </Depth>
            <Depth depth={36} px={px} py={py} className="layer note-convert">
              <Note icon={<IconSwap size={16} />} tone="swap" title="$200 → ৳24,460" meta="Sent to bKash in seconds" />
            </Depth>
            <Depth depth={70} px={px} py={py} className="layer note-card">
              <Note icon={<IconSnow size={16} />} tone="frozen" title="Card •••• 2704 frozen" meta="Payments paused" />
            </Depth>
          </m.div>
        </div>

        <m.div className="container hero-foot" {...rise(1)}>
          <div className="hero-stores">
            <span className="store-pill" aria-label="Download on the App Store">
              <AppleLogo size={24} />
              <span className="store-text">
                <small>Download on the</small>
                <b>App Store</b>
              </span>
            </span>
            <a
              className="store-pill"
              href={PLAY_STORE_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Get it on Google Play"
            >
              <PlayLogo size={22} />
              <span className="store-text">
                <small>Get it on</small>
                <b>Google Play</b>
              </span>
            </a>
          </div>
          <a className="scroll-cue" href="#features" aria-label="Scroll to features">
            <span className="scroll-mouse">
              <i />
            </span>
            Scroll
          </a>
        </m.div>
      </section>
    </LazyMotion>
  );
}
