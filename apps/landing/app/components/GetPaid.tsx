'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion } from 'framer-motion';
import { Flag } from './Flag';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import { IconBank, IconCheck, IconLink, IconQr } from './icons';

type Way = 'account' | 'link' | 'qr';

const WAYS: Array<{ id: Way; icon: React.ReactNode; title: string; body: string }> = [
  {
    id: 'account',
    icon: <IconBank />,
    title: 'Your own account details',
    body: 'A USD account number and USDT address in your name. Clients and employers pay you by bank transfer or in crypto.',
  },
  {
    id: 'link',
    icon: <IconLink />,
    title: 'Payment links',
    body: 'Set an amount, share the link anywhere. They pay with NyZen or any card.',
  },
  {
    id: 'qr',
    icon: <IconQr />,
    title: 'Your QR code',
    body: 'Anyone nearby scans it and pays you, in the currency you choose.',
  },
];

const CYCLE_MS = 5200;

// A fixed pattern that reads as a QR code; it is decoration, not a code to scan.
const QR_ON = Array.from({ length: 81 }, (_, index) => {
  const row = Math.floor(index / 9);
  const col = index % 9;
  const finder = (row < 3 && col < 3) || (row < 3 && col > 5) || (row > 5 && col < 3);
  return finder || (index * 7 + row * 3 + col * 5) % 4 === 0;
});

function AccountDemo() {
  const rows = [
    ['Account holder', 'Ayesha Rahman'],
    ['Account number', '8490 2213 7765'],
    ['Routing number (ACH)', '026 073 150'],
    ['SWIFT / BIC', 'CMFGUS33'],
    ['Account type', 'Checking'],
  ];
  return (
    <div className="paid-demo account-demo">
      <div className="paid-demo-head">
        <Flag code="USD" size={22} />
        <span>
          <b>Your USD account</b>
          <small>Share these to get paid</small>
        </span>
        <span className="demo-ready">
          <IconCheck size={12} /> Ready
        </span>
      </div>
      {rows.map(([label, value]) => (
        <div key={label} className="account-row">
          <span>
            <small>{label}</small>
            <b>{value}</b>
          </span>
          <i aria-hidden>⧉</i>
        </div>
      ))}
    </div>
  );
}

function LinkDemo() {
  return (
    <div className="paid-demo link-demo">
      <div className="link-demo-top">
        <span className="link-avatar">AR</span>
        <span>
          <small>Pay</small>
          <b>Ayesha Rahman</b>
        </span>
      </div>
      <b className="link-amount">$250.00</b>
      <span className="link-note">Logo design · 2 revisions</span>
      <span className="link-url">nyzen.one/pay/ayesha-logo</span>
      <span className="link-pay">Pay with card or NyZen</span>
    </div>
  );
}

function QrDemo() {
  return (
    <div className="paid-demo qr-demo">
      <small>Scan to pay Ayesha</small>
      <b className="qr-amount">৳ 1,500</b>
      <div className="qr-grid" aria-hidden>
        {QR_ON.map((on, index) => (
          <i key={index} className={on ? 'on' : ''} />
        ))}
        <span className="qr-logo">N</span>
      </div>
      <span className="qr-tag">@ayesha</span>
    </div>
  );
}

/** Three ways money reaches you; pick one and see what a payer sees. */
export function GetPaid() {
  const reduced = useReducedMotion();
  const [way, setWay] = useState<Way>('account');
  const [auto, setAuto] = useState(true);

  // Walks through the three on its own until someone picks one.
  useEffect(() => {
    if (!auto || reduced) return undefined;
    const timer = setTimeout(() => {
      const next = WAYS[(WAYS.findIndex((item) => item.id === way) + 1) % WAYS.length].id;
      setWay(next);
    }, CYCLE_MS);
    return () => clearTimeout(timer);
  }, [auto, reduced, way]);

  return (
    <LazyMotion features={domAnimation}>
      <section className="section section-light" id="get-paid">
        <div className="container getpaid-grid">
          <Reveal className="paid-stage">
            <div className="paid-stage-glow" aria-hidden />
            <AnimatePresence mode="wait">
              <m.div
                key={way}
                initial={reduced ? false : { opacity: 0, y: 20, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -16, scale: 0.97 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                aria-hidden
              >
                {way === 'account' ? <AccountDemo /> : way === 'link' ? <LinkDemo /> : <QrDemo />}
              </m.div>
            </AnimatePresence>
            <div className="link-paid">
              <span className="link-paid-icon">
                <IconCheck size={16} />
              </span>
              <span>
                <b>Acme Studio paid $250.00</b>
                <small>Landed in your USD balance</small>
              </span>
            </div>
          </Reveal>

          <div className="getpaid-copy">
            <SectionHead
              index="04"
              label="Get paid"
              title={
                <>
                  Money comes to you, <em>however it travels.</em>
                </>
              }
              sub="Freelancer, small shop or just splitting dinner, NyZen gives people the easiest way to pay you, and tells you who paid the moment it lands."
            />
            <div className="ways" role="tablist" aria-label="Ways to get paid">
              {WAYS.map((item) => {
                const on = item.id === way;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    className={`way${on ? ' on' : ''}`}
                    data-glow=""
                    onClick={() => {
                      setAuto(false);
                      setWay(item.id);
                    }}
                  >
                    <span className="tile-icon">{item.icon}</span>
                    <span className="way-text">
                      <b>{item.title}</b>
                      <small>{item.body}</small>
                    </span>
                    {on && auto && !reduced ? (
                      <m.span
                        key={way}
                        className="way-progress"
                        initial={{ scaleX: 0 }}
                        animate={{ scaleX: 1 }}
                        transition={{ duration: CYCLE_MS / 1000, ease: 'linear' }}
                      />
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </LazyMotion>
  );
}
