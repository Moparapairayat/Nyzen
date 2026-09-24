'use client';

import { useState } from 'react';
import Image from 'next/image';
import { LazyMotion, domAnimation, m, useReducedMotion } from 'framer-motion';

const fade = { hidden: { opacity: 0, y: 18 }, visible: { opacity: 1, y: 0 } };

const features = [
  ['↗', 'Instant global transfers', 'Move money across borders in milliseconds.'],
  ['▣', 'Smarter card management', 'Your card, in your control.'],
  ['◉', 'Real-time alerts', 'Stay informed with instant notifications.'],
  ['◌', 'Smart spending insights', 'See the rhythm behind your money.'],
];

function Arrow() {
  return <span aria-hidden="true">↗</span>;
}

function AppleStoreIcon() {
  return (
    <svg width="22" height="24" viewBox="0 0 170 170" fill="currentColor">
      <path d="M150.37 130.25c-2.45 5.66-5.35 10.87-8.71 15.66-4.58 6.53-8.33 11.05-11.22 13.56-4.48 4.12-9.28 6.23-14.42 6.35-3.69 0-8.14-1.05-13.32-3.18-5.19-2.12-9.97-3.17-14.34-3.17-4.58 0-9.49 1.05-14.75 3.17-5.26 2.13-9.5 3.24-12.74 3.35-4.35.13-9.16-1.9-14.42-6.08-3.7-3.04-7.59-7.71-11.66-14.01-6.19-9.61-10.9-20.3-14.13-32.07-3.23-11.77-4.85-23.01-4.85-33.72 0-14.36 3.63-26.24 10.89-35.64 7.26-9.4 16.5-14.18 27.72-14.35 4.9 0 10.45 1.25 16.65 3.76 6.2 2.51 10.23 3.82 12.09 3.93 1.48-.11 5.86-1.54 13.14-4.29 7.28-2.75 13.54-3.93 18.78-3.54 14.59 1.1 26.22 6.66 34.89 16.68-12.85 7.74-19.12 18.57-18.81 32.5.21 10.89 4.29 20.15 12.24 27.78 3.92 3.81 8.38 6.75 13.38 8.81-2.94 8.71-6.32 17.2-10.14 25.46zM119.22 33.15c0-7.39 2.65-14.28 7.95-20.67 5.3-6.39 11.95-10.55 19.95-12.48.54 1.41.81 2.83.81 4.25 0 7.39-2.61 14.39-7.83 21-5.22 6.61-11.97 10.74-20.25 12.39-.11-1.42-.63-2.91-.63-4.49z" />
    </svg>
  );
}

function GooglePlayIcon() {
  return (
    <svg width="21" height="22" viewBox="0 0 24 24" fill="none">
      <path d="M3.6 1.4c-.4.4-.6 1-.6 1.8v17.6c0 .8.2 1.4.6 1.8l.1.1 9.9-9.9v-.2L3.7 1.3l-.1.1z" fill="#4285F4" />
      <path d="M16.9 16l-3.3-3.3v-.2l3.3-3.3.1.1 3.9 2.2c1.1.6 1.1 1.7 0 2.3l-4 2.2z" fill="#FBBC04" />
      <path d="M13.6 12.5L3.6 22.5c.4.4 1.1.5 1.9.1l11.4-6.5-3.3-3.6z" fill="#EA4335" />
      <path d="M13.6 12.5l3.3-3.6L5.5 2.4c-.8-.4-1.5-.3-1.9.1l10 10z" fill="#34A853" />
    </svg>
  );
}

function PlaidIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
      <rect x="2" y="2" width="4" height="4" rx="1" />
      <rect x="10" y="2" width="4" height="4" rx="1" />
      <rect x="18" y="2" width="4" height="4" rx="1" />
      <rect x="6" y="6" width="4" height="4" rx="1" />
      <rect x="14" y="6" width="4" height="4" rx="1" />
      <rect x="2" y="10" width="4" height="4" rx="1" />
      <rect x="10" y="10" width="4" height="4" rx="1" />
      <rect x="18" y="10" width="4" height="4" rx="1" />
      <rect x="6" y="14" width="4" height="4" rx="1" />
      <rect x="14" y="14" width="4" height="4" rx="1" />
      <rect x="2" y="18" width="4" height="4" rx="1" />
      <rect x="10" y="18" width="4" height="4" rx="1" />
      <rect x="18" y="18" width="4" height="4" rx="1" />
    </svg>
  );
}

function ShieldCheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" fill="#ffffff" />
      <path d="M9 12l2 2 4-4" stroke="#172147" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function AppStoreAIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
      <rect width="24" height="24" rx="6" fill="#0071E3" />
      <path d="M12 5.5l-5.5 10.5h2.4l1.1-2.2h4l1.1 2.2h2.4L12 5.5zm0 4.2l1.3 2.6h-2.6L12 9.7z" fill="#ffffff" />
    </svg>
  );
}

function USFlag() {
  return (
    <svg width="22" height="15" viewBox="0 0 640 480" style={{ borderRadius: '2px', display: 'inline-block' }}>
      <path fill="#bd3d44" d="M0 0h640v480H0z"/>
      <path stroke="#fff" strokeWidth="37" d="M0 55.4h640M0 129.2h640M0 203.1h640M0 277h640M0 350.8h640M0 424.6h640"/>
      <path fill="#192f5d" d="M0 0h260v258.5H0z"/>
      <circle cx="130" cy="129" r="70" fill="#ffffff" opacity="0.4"/>
    </svg>
  );
}

function EgyptFlag() {
  return (
    <svg width="22" height="15" viewBox="0 0 900 600" style={{ borderRadius: '2px', display: 'inline-block' }}>
      <path fill="#c8102e" d="M0 0h900v200H0z"/>
      <path fill="#ffffff" d="M0 200h900v200H0z"/>
      <path fill="#000000" d="M0 400h900v200H0z"/>
      <circle cx="450" cy="300" r="28" fill="#c49a45"/>
    </svg>
  );
}

type SupportedCurrency = 'EGP' | 'BDT' | 'EUR' | 'GBP';

const CURRENCIES: Record<SupportedCurrency, { flagNode: React.ReactNode; rate: number }> = {
  EGP: { flagNode: <EgyptFlag />, rate: 51.85 },
  BDT: { flagNode: <EgyptFlag />, rate: 121.50 },
  EUR: { flagNode: <EgyptFlag />, rate: 0.92 },
  GBP: { flagNode: <EgyptFlag />, rate: 0.78 },
};

function Landing() {
  const reduced = useReducedMotion();
  const [sendAmount, setSendAmount] = useState<string>('500');
  const [currency, setCurrency] = useState<SupportedCurrency>('BDT');

  const currList: SupportedCurrency[] = ['BDT', 'EUR', 'GBP', 'EGP'];
  const handleCycleCurrency = () => {
    const idx = currList.indexOf(currency);
    setCurrency(currList[(idx + 1) % currList.length]);
  };

  const parsedSend = parseFloat(sendAmount) || 0;
  const fee = parsedSend === 500 ? 4.5 : Math.round(parsedSend * 0.009 * 100) / 100;
  const netConvert = Math.max(0, parsedSend - fee);
  const currentConfig = CURRENCIES[currency];
  const receiveTotal = (netConvert * currentConfig.rate).toFixed(2);

  const reveal = reduced ? {} : { initial: 'hidden', whileInView: 'visible', viewport: { once: true, amount: 0.15 }, transition: { duration: 0.55 } };

  const rateCalculator = (
    <div className="elevate-rate-card">
      <div className="card-input-group"><label className="input-group-label">You send exactly</label><div className="input-row-box"><input type="text" inputMode="decimal" value={sendAmount} onChange={(e) => setSendAmount(e.target.value.replace(/[^0-9.]/g, ''))} className="rate-number-input" aria-label="Send amount" /><div className="currency-badge"><span className="flag"><USFlag /></span><span className="code">USD</span><span className="chevron">⌄</span></div></div></div>
      <div className="rate-breakdown"><div className="breakdown-line"><span className="calc-val">− ${fee.toFixed(2).replace(/\.00$/, '')}</span><span className="calc-lbl">Our fee</span></div><div className="breakdown-separator" /><div className="breakdown-line"><span className="calc-val">− ${netConvert.toFixed(1).replace(/\.0$/, '')}</span><span className="calc-lbl">Total amount we&apos;ll convert</span></div><div className="breakdown-line live-rate-row"><span className="calc-val">× $1.00 = {currency} {currentConfig.rate.toFixed(2)}</span><span className="calc-lbl">Estimated rate <span className="live-rate-icon">ⓘ</span></span></div></div>
      <div className="card-input-group"><label className="input-group-label">You&apos;ll receive</label><div className="input-row-box"><span className="rate-number-output">{receiveTotal}</span><button type="button" className="currency-badge currency-select-btn" onClick={handleCycleCurrency} title="Click to switch currency"><span className="flag">{currentConfig.flagNode}</span><span className="code">{currency}</span><span className="chevron">⌄</span></button></div></div>
      <button type="button" className="get-rate-cta-btn">See your rate</button>
    </div>
  );

  return (
    <main>
      <section className="elevate-hero-wrapper" id="top">
        {/* Top Floating Pill Capsule Navbar */}
        <header className="elevate-header">
          <div className="header-container">
            <a href="#top" className="brand-link">
              <Image className="brand-wordmark" src="/brand/nyzen-wordmark.png" alt="NyZen" width={486} height={143} priority />
            </a>
            <div className="header-nav-group">
              <nav className="header-nav">
                <a href="#top">Personal</a>
                <a href="#about">About</a>
                <a href="#features">Features</a>
                <a href="#solutions">For business</a>
                <a href="#join">Roadmap</a>
              </nav>
              <a className="download-app-btn" href="#join">
                Get NyZen
              </a>
            </div>
          </div>
        </header>

        {/* Hero Grid */}
        <div className="elevate-grid">
          {/* Left Column: Heading, Subtitle, Badges & Legal */}
          <div className="elevate-copy">
            <h1 className="elevate-headline">
              <span className="headline-muted">YOUR MONEY</span>
              <span className="headline-bright">IN MOTION</span>
            </h1>

            <p className="elevate-subtext">
              Your life moves fast. Make your money move with you—send, receive, save and stay in control from one calm space.
            </p>

            <div className="elevate-store-badges">
              <a href="#join" className="store-pill-btn">
                <span className="store-pill-icon"><AppleStoreIcon /></span>
                <span className="store-pill-text">
                  <small>Download on the</small>
                  <b>App Store</b>
                </span>
              </a>

              <a href="#join" className="store-pill-btn">
                <span className="store-pill-icon"><GooglePlayIcon /></span>
                <span className="store-pill-text">
                  <small>GET IT ON</small>
                  <b>Google Play</b>
                </span>
              </a>
            </div>

            <p className="elevate-disclaimer">
              A more thoughtful way to move through everyday money. Built around clarity, control and your next move. <span className="disclaimer-info-icon" title="NyZen product information">ⓘ</span>
            </p>
          </div>

          <div className="nyzen-card-stage" aria-label="NyZen virtual card collection">
            <div className="card-stage-orbit orbit-a" /><div className="card-stage-orbit orbit-b" />
            <div className="app-card app-card-marble"><Image src="/brand/marble.jpg" alt="NyZen Marble virtual card" fill sizes="(max-width: 900px) 75vw, 420px" /><span>NYZEN</span><b>•••• 4892</b><small>VISA</small></div>
            <div className="app-card app-card-jade"><div className="jade-sheen" /><div className="jade-rays"><i /><i /><i /><i /><i /><i /><i /><i /><i /></div><div className="jade-top"><Image src="/brand/nyzen-wordmark.png" alt="NyZen" width={118} height={35} /><span>VISA</span></div><div className="card-chip"><i /><i /><b /></div><div className="contactless">⌁</div><b className="jade-number">•••• &nbsp; 2704</b><div className="jade-bottom"><span><small>CARD HOLDER</small><b>NYZEN MEMBER</b></span><span><small>VALID THRU</small><b>09/29</b></span></div></div>
            <div className="card-stage-note"><i>✦</i><span><b>Made for your flow</b><small>Virtual cards, your way</small></span></div>
          </div>
          {/* Right Column: Currency Converter Card */}
          <div className="elevate-rate-card old-rate-card">
            <div className="card-input-group">
              <label className="input-group-label">You send exactly</label>
              <div className="input-row-box">
                <input
                  type="text"
                  inputMode="decimal"
                  value={sendAmount}
                  onChange={(e) => setSendAmount(e.target.value.replace(/[^0-9.]/g, ''))}
                  className="rate-number-input"
                  aria-label="Send amount"
                />
                <div className="currency-badge">
                  <span className="flag"><USFlag /></span>
                  <span className="code">USD</span>
                  <span className="chevron">⌄</span>
                </div>
              </div>
            </div>

            <div className="rate-breakdown">
              <div className="breakdown-line">
                <span className="calc-val">− ${fee.toFixed(2).replace(/\.00$/, '')}</span>
                <span className="calc-lbl">Our fee</span>
              </div>
              <div className="breakdown-separator" />
              <div className="breakdown-line">
                <span className="calc-val">− ${netConvert.toFixed(1).replace(/\.0$/, '')}</span>
                <span className="calc-lbl">Total amount we&apos;ll convert</span>
              </div>
              <div className="breakdown-line live-rate-row">
                <span className="calc-val">× $1.00 = {currency} {currentConfig.rate.toFixed(2)}</span>
                <span className="calc-lbl">
                  Estimated rate <span className="live-rate-icon">ⓘ</span>
                </span>
              </div>
            </div>

            <div className="card-input-group">
              <label className="input-group-label">You&apos;ll receive</label>
              <div className="input-row-box">
                <span className="rate-number-output">
                  {receiveTotal}
                </span>
                <button
                  type="button"
                  className="currency-badge currency-select-btn"
                  onClick={handleCycleCurrency}
                  title="Click to switch currency"
                >
                  <span className="flag">{currentConfig.flagNode}</span>
                  <span className="code">{currency}</span>
                  <span className="chevron">⌄</span>
                </button>
              </div>
            </div>

            <button type="button" className="get-rate-cta-btn">
              See your rate
            </button>
          </div>
        </div>

        {/* Social Proof Trust Strip */}
        <div className="elevate-trust-strip">
          <div className="partner-cell logo-only"><div className="partner-mark visa-mark">VISA</div></div>
          <div className="partner-cell logo-only"><div className="partner-mark mc-mark"><i /><i /></div></div>
          <div className="partner-cell logo-only"><div className="partner-mark didit-mark">D</div></div>
          <div className="partner-cell logo-only"><div className="partner-mark signal-mark">✦</div></div>
          <div className="partner-cell logo-only nyzen-rail"><div className="partner-mark"><Image src="/brand/nyzen-white-mark.png" alt="NyZen" width={40} height={40} /></div></div>
        </div>
      </section>

      <section className="rate-section" aria-label="NyZen rate calculator"><div className="rate-section-copy"><span>NYZEN / GLOBAL FLOW</span><h2>Move money<br />with <em>clarity.</em></h2><p>Get a clear estimate before your next transfer. No surprises—just a confident next move.</p></div>{rateCalculator}</section>

    </main>
  );
}

export default function Home() {
  return (
    <LazyMotion features={domAnimation}>
      <Landing />
    </LazyMotion>
  );
}
