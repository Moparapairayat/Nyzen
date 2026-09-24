'use client';

import { useState } from 'react';
import { AnimatePresence, LazyMotion, domAnimation, m } from 'framer-motion';
import { CardArt, type CardDesign, NyzenCard } from './NyzenCard';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import { IconBolt, IconEyeOff, IconLaptop, IconSliders, IconSnow } from './icons';

// The six designs the app offers, with the names the app's picker shows.
const DESIGNS: Array<{ id: CardDesign; label: string }> = [
  { id: 'jade', label: 'Jade' },
  { id: 'burgundy', label: 'Bordeaux' },
  { id: 'signature', label: 'Signature' },
  { id: 'pulse', label: 'Pulse' },
  { id: 'marble', label: 'Marble' },
  { id: 'aurora', label: 'Aurora' },
];

function Toggle({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`toggle${on ? ' on' : ''}`}
      onClick={onChange}
    >
      <i />
    </button>
  );
}

/** Every card control the app has, and two of them working live on the card beside them. */
export function Cards() {
  const [design, setDesign] = useState<CardDesign>('jade');
  const [network, setNetwork] = useState<'visa' | 'mastercard'>('visa');
  const [frozen, setFrozen] = useState(false);
  const [online, setOnline] = useState(true);

  const controls = [
    {
      icon: <IconSnow size={20} />,
      title: 'Freeze card',
      body: 'Pause every payment the moment something looks off.',
      toggle: <Toggle on={frozen} onChange={() => setFrozen((value) => !value)} label="Freeze card" />,
    },
    {
      icon: <IconLaptop size={20} />,
      title: 'Online payments',
      body: 'Shut off shops and subscriptions with one switch.',
      toggle: <Toggle on={online} onChange={() => setOnline((value) => !value)} label="Online payments" />,
    },
    { icon: <IconSliders size={20} />, title: 'Your own spending caps', body: 'A daily or monthly ceiling for each card.' },
    { icon: <IconEyeOff size={20} />, title: 'Details stay hidden', body: 'Number and CVV show only after your PIN or fingerprint.' },
    { icon: <IconBolt size={20} />, title: 'Ready in minutes', body: 'Pick a design, name it, and pay online straight away.' },
  ];

  return (
    <LazyMotion features={domAnimation}>
      <section className="section section-dark" id="cards">
        <div className="section-glow" aria-hidden />
        <div className="container cards-grid">
          <div className="cards-copy">
            <SectionHead
              index="03"
              label="Virtual cards"
              dark
              title={
                <>
                  A card for every <em>part of your life.</em>
                </>
              }
              sub="One for subscriptions, one for travel, one for the online shop you’re not sure about. Try the switches — the card answers."
            />
            <ul className="control-list">
              {controls.map((item, index) => (
                <Reveal as="li" glow key={item.title} delay={0.05 * index} className="control-item">
                  <span className="control-icon">{item.icon}</span>
                  <span className="control-text">
                    <b>{item.title}</b>
                    <small>{item.body}</small>
                  </span>
                  {item.toggle ?? null}
                </Reveal>
              ))}
            </ul>
          </div>

          <Reveal className="cards-stage" delay={0.1}>
            <div className="card-float">
              <div className="card-deck" aria-hidden>
                {DESIGNS.filter((item) => item.id !== design)
                  .slice(0, 4)
                  .map((item) => (
                    <NyzenCard key={item.id} design={item.id} className="deck-card" />
                  ))}
              </div>
              <div className={`card-tilt${frozen ? ' is-frozen' : ''}`}>
                <NyzenCard design={design} network={network} className="nz-large" />
                <AnimatePresence>
                  {frozen ? (
                    <m.div
                      key="frost"
                      className="card-frost"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.45 }}
                    >
                      <span className="frost-badge">
                        <IconSnow size={16} /> Frozen
                      </span>
                    </m.div>
                  ) : null}
                </AnimatePresence>
                <AnimatePresence>
                  {!online && !frozen ? (
                    <m.span
                      key="online"
                      className="card-flag"
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                    >
                      <IconLaptop size={14} /> Online payments off
                    </m.span>
                  ) : null}
                </AnimatePresence>
              </div>
            </div>

            <div className="network-switch" role="radiogroup" aria-label="Card network">
              {(['visa', 'mastercard'] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  role="radio"
                  aria-checked={network === item}
                  className={network === item ? 'on' : ''}
                  onClick={() => setNetwork(item)}
                >
                  {item === 'visa' ? (
                    <b className="network-visa">VISA</b>
                  ) : (
                    <>
                      <span className="network-mc" aria-hidden>
                        <i />
                        <i />
                      </span>
                      Mastercard
                    </>
                  )}
                </button>
              ))}
            </div>
            <div className="design-picker" role="radiogroup" aria-label="Card design">
              {DESIGNS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={design === item.id}
                  className={`design-swatch${design === item.id ? ' on' : ''}`}
                  onClick={() => setDesign(item.id)}
                >
                  <span className="swatch">
                    <CardArt design={item.id} compact />
                  </span>
                  {item.label}
                </button>
              ))}
            </div>
          </Reveal>
        </div>
      </section>
    </LazyMotion>
  );
}
