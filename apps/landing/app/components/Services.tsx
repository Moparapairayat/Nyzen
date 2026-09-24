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
const GROUPS: Array<{ title: string; tint: string; items: Array<{ icon: ReactNode; label: string }> }> = [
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
      { icon: <IconPiggy />, label: 'Savings' },
      { icon: <IconTrend />, label: 'Investment' },
      { icon: <IconCash />, label: 'Loans' },
      { icon: <IconUsers />, label: 'Microfinance' },
    ],
  },
  {
    title: 'Send abroad',
    tint: '#0891B2',
    items: [{ icon: <IconGlobe />, label: 'Remittance' }],
  },
  {
    title: 'Rewards & giving',
    tint: '#DB2777',
    items: [
      { icon: <IconTrophy />, label: 'Rewards' },
      { icon: <IconTag />, label: 'Coupons' },
      { icon: <IconGift />, label: 'Gift cards' },
      { icon: <IconHeart />, label: 'Donations' },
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
              Twenty-plus services. <em>One calm app.</em>
            </>
          }
          sub="From paying a shop to paying school fees, sending home or growing your savings, it's all a tap away."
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
                  <span key={item.label} className="service-item">
                    <i style={{ color: group.tint, background: `${group.tint}14` }}>{item.icon}</i>
                    {item.label}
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
