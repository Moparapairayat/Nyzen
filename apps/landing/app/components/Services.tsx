import type { ReactNode } from 'react';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import {
  IconBank,
  IconBolt,
  IconBook,
  IconCard,
  IconCash,
  IconGift,
  IconGlobe,
  IconHeart,
  IconLink,
  IconPhone,
  IconPiggy,
  IconQr,
  IconReceipt,
  IconRequest,
  IconSend,
  IconSwap,
  IconTag,
  IconTrend,
  IconTrophy,
  IconUsers,
} from './icons';

// The same groups as the app's All services screen.
// `soon` marks services that keep their place but aren't open yet, as in the app.
const GROUPS: Array<{ title: string; tint: string; items: Array<{ icon: ReactNode; label: string; soon?: boolean }> }> = [
  {
    title: 'Move money',
    tint: '#007A6C',
    items: [
      { icon: <IconSend />, label: 'Send' },
      { icon: <IconRequest />, label: 'Request' },
      { icon: <IconQr />, label: 'Pay merchants' },
      { icon: <IconSwap />, label: 'Convert' },
      { icon: <IconLink />, label: 'Payment links' },
    ],
  },
  {
    title: 'Accounts & cards',
    tint: '#2563EB',
    items: [
      { icon: <IconCard />, label: 'Virtual cards' },
      { icon: <IconBank />, label: 'Account details' },
      { icon: <IconBank />, label: 'Bank transfer' },
      { icon: <IconReceipt />, label: 'Statements' },
    ],
  },
  {
    title: 'Bills & top-up',
    tint: '#D97706',
    items: [
      { icon: <IconBolt />, label: 'Bill pay' },
      { icon: <IconPhone />, label: 'Mobile recharge' },
      { icon: <IconCash />, label: 'Mobile wallets' },
      { icon: <IconBook />, label: 'Education fees' },
    ],
  },
  {
    title: 'Save & grow',
    tint: '#7C3AED',
    items: [
      { icon: <IconPiggy />, label: 'Savings', soon: true },
      { icon: <IconTrend />, label: 'Investment', soon: true },
      { icon: <IconCash />, label: 'Loans', soon: true },
      { icon: <IconUsers />, label: 'Microfinance', soon: true },
    ],
  },
  {
    title: 'Send abroad',
    tint: '#0891B2',
    items: [{ icon: <IconGlobe />, label: 'Remittance', soon: true }],
  },
  {
    title: 'Rewards & giving',
    tint: '#DB2777',
    items: [
      { icon: <IconTrophy />, label: 'Rewards' },
      { icon: <IconTag />, label: 'Promo codes' },
      { icon: <IconGift />, label: 'Gift cards', soon: true },
      { icon: <IconHeart />, label: 'Donations', soon: true },
    ],
  },
];

/** Every service in the app, grouped the way the app groups them. */
export function Services() {
  return (
    <section className="section section-light services-section" id="services">
      <div className="container">
        <SectionHead
          index="02"
          label="All services"
          center
          title={
            <>
              Every way to move money. <em>One calm app.</em>
            </>
          }
          sub="From paying a shop to paying school fees or sending money home, it's all a tap away. More is on the way."
        />
        <div className="services-grid">
          {GROUPS.map((group, index) => (
            <Reveal
              key={group.title}
              glow
              className="service-group"
              delay={0.05 * index}
            >
              <div className="service-head">
                <span className="service-bar" style={{ background: group.tint }} />
                <b>{group.title}</b>
                <small>{group.items.length}</small>
              </div>
              <div className="service-items">
                {group.items.map((item) => (
                  <span key={item.label} className={`service-item${item.soon ? ' is-soon' : ''}`}>
                    <i style={{ color: group.tint, background: `${group.tint}14` }}>{item.icon}</i>
                    {item.label}
                    {item.soon ? <small className="service-soon">Soon</small> : null}
                  </span>
                ))}
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
