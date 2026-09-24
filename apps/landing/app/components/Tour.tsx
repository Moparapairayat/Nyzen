'use client';

import Image from 'next/image';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconCard, IconSend, IconSnow, IconSwap, IconBolt, IconCheck, IconGlobe, IconShield } from './icons';

type Chapter = {
  key: string;
  shot: string;
  height: number;
  kicker: string;
  title: ReactNode;
  body: string;
  points: string[];
  note: { icon: ReactNode; title: string; sub: string };
};

const CHAPTERS: Chapter[] = [
  {
    key: 'home',
    shot: '/brand/tour-home.png',
    height: 1470,
    kicker: 'Home',
    title: (
      <>
        Every currency,
        <br />
        one calm screen.
      </>
    ),
    body: 'Dollars, euros, pounds and taka sit side by side. Tap a currency to switch, and see everything you hold in one total.',
    points: ['USD, EUR, GBP and BDT balances', 'Cards and recent people up front', 'Hide your balance with one tap'],
    note: { icon: <IconGlobe size={16} />, title: '4 currencies', sub: '≈ $12,256.74 in total' },
  },
  {
    key: 'send',
    shot: '/brand/tour-send.png',
    height: 1457,
    kicker: 'Send',
    title: (
      <>
        Pay anyone by
        <br />
        name, tag or phone.
      </>
    ),
    body: 'Find people by their ZenTag, phone number or QR code. Favourites stay at the top, and every account is verified before you pay.',
    points: ['ZenTag, phone or QR', 'Verified people, marked clearly', 'Arrives in seconds, NyZen to NyZen'],
    note: { icon: <IconSend size={16} />, title: 'Sent to Sophia', sub: 'Arrived instantly' },
  },
  {
    key: 'cards',
    shot: '/brand/tour-cards.png',
    height: 1488,
    kicker: 'Cards',
    title: (
      <>
        Virtual cards,
        <br />
        on your terms.
      </>
    ),
    body: 'Make a Visa or Mastercard in a minute and pay online anywhere. Top it up, freeze it, set its limits, all from one screen.',
    points: ['Visa and Mastercard', 'Freeze and unfreeze instantly', 'Limits and settings per card'],
    note: { icon: <IconSnow size={16} />, title: 'Card frozen', sub: 'Unfreeze whenever you like' },
  },
  {
    key: 'convert',
    shot: '/brand/tour-convert.png',
    height: 1478,
    kicker: 'Convert',
    title: (
      <>
        Swap currencies
        <br />
        at a rate you see.
      </>
    ),
    body: 'See the exact rate and fee before you convert. The rate is held for you while you decide, so what you see is what you get.',
    points: ['Rate and fee shown up front', 'Rate held while you decide', 'Money lands in your balance at once'],
    note: { icon: <IconSwap size={16} />, title: '1 USD = 120.99 BDT', sub: 'Rate held for 30s' },
  },
];

const ICONS = [
  <IconGlobe key="g" size={16} />,
  <IconSend key="s" size={16} />,
  <IconCard key="c" size={16} />,
  <IconSwap key="x" size={16} />,
];

/**
 * A walk through the real app. On wide screens the phone stays put while the story scrolls past
 * it, and its screen changes to match the chapter being read. On phones each chapter carries its
 * own screenshot.
 */
export function Tour() {
  const [active, setActive] = useState(0);
  const chapters = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    // The chapter crossing the middle of the viewport is the one on screen.
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActive(Number((entry.target as HTMLElement).dataset.index));
        });
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    chapters.current.forEach((el) => el && observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <section className="tour" id="tour" data-active={CHAPTERS[active].key}>
      <div className="tour-bg" aria-hidden />
      <div className="container">
        <div className="tour-head">
          <span className="tour-eyebrow">
            <IconBolt size={14} /> A look inside
          </span>
          <h2 className="section-title light">The whole app, in four screens.</h2>
        </div>

        <div className="tour-grid">
          <div className="tour-chapters">
            {CHAPTERS.map((chapter, index) => (
              <article
                key={chapter.key}
                ref={(el) => {
                  chapters.current[index] = el;
                }}
                id={`tour-${chapter.key}`}
                data-index={index}
                className={`tour-chapter${active === index ? ' is-active' : ''}`}
              >
                <span className="tour-kicker">
                  <b>{String(index + 1).padStart(2, '0')}</b>
                  {chapter.kicker}
                </span>
                <h3 className="tour-title">{chapter.title}</h3>
                <p className="tour-body">{chapter.body}</p>
                <ul className="tour-points">
                  {chapter.points.map((point) => (
                    <li key={point}>
                      <IconCheck size={14} />
                      {point}
                    </li>
                  ))}
                </ul>

                <div className="tour-inline" aria-hidden>
                  <div className="tour-phone">
                    <div className="tour-screen">
                      <Image
                        className="tour-shot is-on"
                        src={chapter.shot}
                        alt=""
                        width={720}
                        height={chapter.height}
                        sizes="280px"
                      />
                      <span className="tour-island" />
                    </div>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="tour-stage">
            <div className="tour-sticky">
              <div className="tour-phone-wrap">
                <div className="tour-phone" aria-hidden>
                  <div className="tour-screen">
                    {CHAPTERS.map((chapter, index) => (
                      <Image
                        key={chapter.key}
                        className={`tour-shot${active === index ? ' is-on' : index < active ? ' is-past' : ''}`}
                        src={chapter.shot}
                        alt=""
                        width={720}
                        height={chapter.height}
                        sizes="340px"
                      />
                    ))}
                    <span className="tour-island" />
                    <span className="tour-glare" />
                  </div>
                </div>

                {CHAPTERS.map((chapter, index) => (
                  <div key={chapter.key} className={`tour-note n-${chapter.key}${active === index ? ' is-on' : ''}`}>
                    <span className="tour-note-icon">{chapter.note.icon}</span>
                    <span>
                      <b>{chapter.note.title}</b>
                      <small>{chapter.note.sub}</small>
                    </span>
                  </div>
                ))}
              </div>

              <nav className="tour-rail" aria-label="App tour">
                {CHAPTERS.map((chapter, index) => (
                  <a
                    key={chapter.key}
                    href={`#tour-${chapter.key}`}
                    className={active === index ? 'is-on' : ''}
                    aria-current={active === index ? 'step' : undefined}
                  >
                    {ICONS[index]}
                    <span>{chapter.kicker}</span>
                  </a>
                ))}
              </nav>

              <p className="tour-trust">
                <IconShield size={14} /> Real screens from the NyZen app
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
