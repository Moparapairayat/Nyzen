import { Flag } from './Flag';
import { Reveal } from './Reveal';
import { SectionHead } from './SectionHead';
import { IconBank, IconCard, IconCheck, IconShield, IconSwap } from './icons';

// The prices the app itself charges today (see the backend's account templates and the card fee).
const ACCOUNTS = [
  { code: 'USD' as const, name: 'US dollar account', open: '$12', monthly: '$3' },
  { code: 'GBP' as const, name: 'British pound account', open: '£10', monthly: '£2.50' },
  { code: 'BDT' as const, name: 'Bangladeshi taka account', open: '৳500', monthly: '৳99' },
];

/** What things cost, stated plainly, with the promise that the app shows the exact figure first. */
export function Pricing() {
  return (
    <section className="section section-light pricing-section" id="pricing">
      <div className="container">
        <SectionHead
          index="06"
          label="Pricing"
          center
          title={
            <>
              Clear fees, <em>shown before you pay.</em>
            </>
          }
          sub="No surprises at the end. Every screen that costs something tells you exactly what, and why, before you confirm."
        />

        <div className="pricing-grid">
          <Reveal glow className="price-card price-feature">
            <span className="price-icon">
              <IconCard />
            </span>
            <b className="price-title">Virtual card</b>
            <div className="price-amount">
              <b>$5</b>
              <small>one-time, to issue</small>
            </div>
            <ul className="price-list">
              <li>
                <IconCheck size={16} /> Visa or Mastercard, your choice of six designs
              </li>
              <li>
                <IconCheck size={16} /> First $5 top-up stays on the card as your money
              </li>
              <li>
                <IconCheck size={16} /> Freeze, caps and online switch included
              </li>
            </ul>
          </Reveal>

          <Reveal glow className="price-card price-accounts" delay={0.05}>
            <span className="price-icon">
              <IconBank />
            </span>
            <b className="price-title">Your own account details</b>
            <p className="price-note">Get paid by bank transfer in your name.</p>
            <div className="price-table" role="table" aria-label="Account details prices">
              <div className="price-row head" role="row">
                <span role="columnheader">Account</span>
                <span role="columnheader">To open</span>
                <span role="columnheader">Monthly</span>
              </div>
              {ACCOUNTS.map((account) => (
                <div key={account.code} className="price-row" role="row">
                  <span role="cell" className="price-account">
                    <Flag code={account.code} size={16} />
                    <b>{account.code}</b>
                    <small>{account.name}</small>
                  </span>
                  <span role="cell">{account.open}</span>
                  <span role="cell">{account.monthly}</span>
                </div>
              ))}
            </div>
            <p className="price-foot">Money arriving in these accounts: from 1% per transfer.</p>
          </Reveal>

          <Reveal glow className="price-card price-everyday" delay={0.1}>
            <span className="price-icon">
              <IconSwap />
            </span>
            <b className="price-title">Everyday money</b>
            <ul className="price-list">
              <li>
                <span>Sending to people</span>
                <b>Shown first</b>
              </li>
              <li>
                <span>Converting currencies</span>
                <b>Rate + fee shown first</b>
              </li>
              <li>
                <span>Bills, recharge, merchants</span>
                <b>Shown first</b>
              </li>
            </ul>
          </Reveal>
        </div>

        <Reveal className="pricing-promise">
          <IconShield size={18} />
          <span>
            Fees can change as partners change theirs. Whatever the price, the app shows the exact amount before you
            confirm, and nothing is taken without asking.
          </span>
        </Reveal>
      </div>
    </section>
  );
}
